const { OAuth2Client } = require('google-auth-library');
const User = require('../user/user.model');
const RefreshToken = require('./refreshToken.model');
const AppError = require('../../utils/appError');
const sendEmail = require('../../utils/email');
const { sha256, randomOtp, safeEqual } = require('../../utils/crypto');
const { appUrl, googleClientId } = require('../../config/env');
const {
  createSession,
  issueRefreshToken,
  signAccessToken,
  verifyRefreshToken,
  revokeAllUserTokens,
} = require('../../utils/tokens');

const googleClient = new OAuth2Client(googleClientId);
const MAX_OTP_ATTEMPTS = 5;

async function sendVerificationEmail(user) {
  const raw = user.createEmailVerificationToken();
  await user.save({ validateBeforeSave: false });
  const link = `${appUrl}/api/v1/auth/verify-email?token=${raw}&email=${encodeURIComponent(user.email)}`;
  await sendEmail({
    to: user.email,
    subject: 'Verify your email',
    text: `Hi ${user.name},\n\nPlease verify your email (valid for 24 hours):\n${link}\n`,
  });
}

// 1) Registration + email verification
exports.register = async ({ name, username, email, password }) => {
  const exists = await User.findOne({ $or: [{ email }, { username }] });
  if (exists) {
    throw new AppError(exists.email === email ? 'Email already in use' : 'Username already taken', 409);
  }
  const user = await User.create({ name, username, email, password });
  await sendVerificationEmail(user);
  return user;
};

exports.verifyEmail = async ({ token, email }) => {
  const user = await User.findOne({
    email,
    emailVerificationToken: sha256(token),
    emailVerificationExpires: { $gt: new Date() },
  }).select('+emailVerificationToken +emailVerificationExpires');
  if (!user) throw new AppError('Verification link is invalid or expired', 400);

  user.isVerified = true;
  user.emailVerificationToken = undefined;
  user.emailVerificationExpires = undefined;
  await user.save({ validateBeforeSave: false });
  return user;
};

exports.resendVerification = async (email) => {
  const user = await User.findOne({ email });
  // Same response whether the user exists or not (prevents account enumeration)
  if (user && !user.isVerified) await sendVerificationEmail(user);
};

// 2) Login & session generation (access token + refresh token)
exports.login = async ({ email, password }, meta) => {
  const user = await User.findOne({ email }).select('+password');
  if (!user || !user.password || !(await user.comparePassword(password))) {
    throw new AppError('Invalid email or password', 401);
  }
  if (!user.isVerified) throw new AppError('Please verify your email first', 403);

  const session = await createSession(user._id, meta);
  return { user, ...session };
};

// 3) Token refreshing (rotation + reuse detection) & revocation
exports.refresh = async (token, meta) => {
  if (!token) throw new AppError('Refresh token is required', 401);

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    throw new AppError('Invalid or expired refresh token', 401);
  }

  const stored = await RefreshToken.findOne({ jti: payload.jti });
  if (!stored) throw new AppError('Invalid refresh token', 401);

  // A revoked token being used again means it may have been stolen: kill every session of this user
  if (stored.revokedAt) {
    await revokeAllUserTokens(stored.user);
    throw new AppError('Refresh token reuse detected, please log in again', 401);
  }

  const user = await User.findById(stored.user);
  if (!user) throw new AppError('User no longer exists', 401);

  const next = await issueRefreshToken(user._id, meta);
  stored.revokedAt = new Date();
  stored.replacedBy = next.jti;
  await stored.save();

  return { user, accessToken: signAccessToken(user._id), refreshToken: next.token };
};

exports.logout = async (token) => {
  if (!token) return;
  try {
    const { jti } = verifyRefreshToken(token);
    await RefreshToken.updateOne({ jti, revokedAt: null }, { revokedAt: new Date() });
  } catch {
    /* token already invalid: nothing to revoke */
  }
};

exports.logoutAll = (userId) => revokeAllUserTokens(userId);

// 4) Password reset flow (OTP)
exports.forgotPassword = async (email) => {
  const user = await User.findOne({ email });
  if (!user) return; // do not reveal whether the email exists

  const otp = randomOtp();
  user.passwordResetOtp = sha256(otp);
  user.passwordResetExpires = new Date(Date.now() + 10 * 60 * 1000);
  user.passwordResetAttempts = 0;
  await user.save({ validateBeforeSave: false });

  await sendEmail({
    to: user.email,
    subject: 'Your password reset code',
    text: `Your password reset code is ${otp}\nIt expires in 10 minutes. If you did not request it, ignore this email.`,
  });
};

exports.resetPassword = async ({ email, otp, newPassword }) => {
  const user = await User.findOne({ email }).select(
    '+passwordResetOtp +passwordResetExpires +passwordResetAttempts +password'
  );
  const invalid = new AppError('Invalid or expired code', 400);

  if (!user || !user.passwordResetOtp || user.passwordResetExpires < new Date()) throw invalid;
  if (user.passwordResetAttempts >= MAX_OTP_ATTEMPTS) {
    throw new AppError('Too many attempts, request a new code', 429);
  }

  if (!safeEqual(sha256(otp), user.passwordResetOtp)) {
    user.passwordResetAttempts += 1;
    await user.save({ validateBeforeSave: false });
    throw invalid;
  }

  user.password = newPassword;
  user.passwordResetOtp = undefined;
  user.passwordResetExpires = undefined;
  user.passwordResetAttempts = 0;
  user.isVerified = true; // the user proved ownership of the email
  await user.save();

  await revokeAllUserTokens(user._id); // log out everywhere
};

// 5) OAuth 2.0: Google sign-in (client sends the Google ID token)
exports.googleLogin = async (idToken, meta) => {
  if (!googleClientId) throw new AppError('Google sign-in is not configured', 501);

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken, audience: googleClientId });
    payload = ticket.getPayload();
  } catch {
    throw new AppError('Invalid Google token', 401);
  }
  if (!payload.email || !payload.email_verified) throw new AppError('Google email is not verified', 401);

  const email = payload.email.toLowerCase();
  let user = await User.findOne({ $or: [{ googleId: payload.sub }, { email }] });

  if (user) {
    if (!user.googleId) {
      user.googleId = payload.sub; // link Google to an existing local account
      user.isVerified = true;
      if (!user.avatar) user.avatar = payload.picture;
      await user.save({ validateBeforeSave: false });
    }
  } else {
    user = await User.create({
      name: payload.name || email.split('@')[0],
      username: await uniqueUsername(email.split('@')[0]),
      email,
      provider: 'google',
      googleId: payload.sub,
      avatar: payload.picture,
      isVerified: true,
    });
  }

  const session = await createSession(user._id, meta);
  return { user, ...session };
};

async function uniqueUsername(base) {
  const clean = base.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 20) || 'user';
  let candidate = clean.length >= 3 ? clean : `${clean}user`;
  while (await User.exists({ username: candidate })) {
    candidate = `${clean}${Math.floor(1000 + Math.random() * 9000)}`;
  }
  return candidate;
}
