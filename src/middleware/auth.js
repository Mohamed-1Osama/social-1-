const jwt = require('jsonwebtoken');
const AppError = require('../utils/appError');
const catchAsync = require('../utils/catchAsync');
const User = require('../modules/user/user.model');
const { jwt: cfg } = require('../config/env');

// Protects routes: requires "Authorization: Bearer <accessToken>"
exports.protect = catchAsync(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new AppError('You are not logged in', 401);

  const payload = jwt.verify(token, cfg.accessSecret); // JWT errors handled in error middleware
  const user = await User.findById(payload.sub);
  if (!user) throw new AppError('User no longer exists', 401);

  // Reject tokens issued before the last password change
  if (user.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
    throw new AppError('Password was changed recently, please log in again', 401);
  }

  req.user = user;
  next();
});
