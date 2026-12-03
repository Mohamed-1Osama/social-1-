const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { jwt: cfg, env } = require('../config/env');
const RefreshToken = require('../modules/auth/refreshToken.model');

const signAccessToken = (userId) =>
  jwt.sign({ sub: String(userId) }, cfg.accessSecret, { expiresIn: cfg.accessExpires });

// Creates a refresh token (JWT with a unique jti) and stores its record in the DB
async function issueRefreshToken(userId, meta = {}) {
  const jti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + cfg.refreshDays * 24 * 60 * 60 * 1000);
  const token = jwt.sign({ sub: String(userId), jti }, cfg.refreshSecret, {
    expiresIn: `${cfg.refreshDays}d`,
  });
  await RefreshToken.create({ jti, user: userId, expiresAt, ip: meta.ip, userAgent: meta.userAgent });
  return { token, jti };
}

async function createSession(userId, meta) {
  const accessToken = signAccessToken(userId);
  const refresh = await issueRefreshToken(userId, meta);
  return { accessToken, refreshToken: refresh.token, refreshJti: refresh.jti };
}

const verifyRefreshToken = (token) => jwt.verify(token, cfg.refreshSecret);

const revokeAllUserTokens = (userId) =>
  RefreshToken.updateMany({ user: userId, revokedAt: null }, { revokedAt: new Date() });

const cookieOptions = () => ({
  httpOnly: true,
  secure: env === 'production',
  sameSite: env === 'production' ? 'strict' : 'lax',
  path: '/api/v1/auth',
  maxAge: cfg.refreshDays * 24 * 60 * 60 * 1000,
});

const setRefreshCookie = (res, token) => res.cookie('refreshToken', token, cookieOptions());
const clearRefreshCookie = (res) => res.clearCookie('refreshToken', { ...cookieOptions(), maxAge: undefined });

module.exports = {
  signAccessToken,
  issueRefreshToken,
  createSession,
  verifyRefreshToken,
  revokeAllUserTokens,
  setRefreshCookie,
  clearRefreshCookie,
};
