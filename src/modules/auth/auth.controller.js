const catchAsync = require('../../utils/catchAsync');
const service = require('./auth.service');
const { setRefreshCookie, clearRefreshCookie } = require('../../utils/tokens');

const meta = (req) => ({ ip: req.ip, userAgent: req.get('user-agent') });

const sendSession = (res, status, { user, accessToken, refreshToken }) => {
  setRefreshCookie(res, refreshToken);
  res.status(status).json({
    status: 'success',
    data: { user, accessToken, refreshToken }, // refreshToken in body is for non-browser clients
  });
};

exports.register = catchAsync(async (req, res) => {
  const user = await service.register(req.body);
  res.status(201).json({
    status: 'success',
    message: 'Registered. Check your email to verify your account.',
    data: { user },
  });
});

exports.verifyEmail = catchAsync(async (req, res) => {
  await service.verifyEmail(req.query);
  res.json({ status: 'success', message: 'Email verified. You can log in now.' });
});

exports.resendVerification = catchAsync(async (req, res) => {
  await service.resendVerification(req.body.email);
  res.json({ status: 'success', message: 'If the account exists and is unverified, an email was sent.' });
});

exports.login = catchAsync(async (req, res) => {
  sendSession(res, 200, await service.login(req.body, meta(req)));
});

exports.refresh = catchAsync(async (req, res) => {
  const token = req.cookies.refreshToken || req.body.refreshToken;
  sendSession(res, 200, await service.refresh(token, meta(req)));
});

exports.logout = catchAsync(async (req, res) => {
  await service.logout(req.cookies.refreshToken || req.body.refreshToken);
  clearRefreshCookie(res);
  res.json({ status: 'success', message: 'Logged out' });
});

exports.logoutAll = catchAsync(async (req, res) => {
  await service.logoutAll(req.user._id);
  clearRefreshCookie(res);
  res.json({ status: 'success', message: 'Logged out from all devices' });
});

exports.forgotPassword = catchAsync(async (req, res) => {
  await service.forgotPassword(req.body.email);
  res.json({ status: 'success', message: 'If the email exists, a reset code was sent.' });
});

exports.resetPassword = catchAsync(async (req, res) => {
  await service.resetPassword(req.body);
  res.json({ status: 'success', message: 'Password updated. Please log in again.' });
});

exports.google = catchAsync(async (req, res) => {
  sendSession(res, 200, await service.googleLogin(req.body.idToken, meta(req)));
});
