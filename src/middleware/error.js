const AppError = require('../utils/appError');
const { env } = require('../config/env');

exports.notFound = (req, res, next) => next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));

// eslint-disable-next-line no-unused-vars
exports.errorHandler = (err, req, res, next) => {
  let error = err;

  if (err.name === 'JsonWebTokenError') error = new AppError('Invalid token', 401);
  else if (err.name === 'TokenExpiredError') error = new AppError('Token expired', 401);
  else if (err.name === 'CastError') error = new AppError(`Invalid ${err.path}`, 400);
  else if (err.name === 'ValidationError') {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    error = new AppError('Validation failed', 400, details);
  } else if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    error = new AppError(`${field} already in use`, 409);
  } else if (err.type === 'entity.parse.failed') error = new AppError('Invalid JSON body', 400);

  const status = error.statusCode || 500;
  if (!error.isOperational) console.error(err);

  res.status(status).json({
    status: status >= 500 ? 'error' : 'fail',
    message: error.isOperational ? error.message : 'Something went wrong',
    ...(error.details && { errors: error.details }),
    ...(env === 'development' && !error.isOperational && { stack: err.stack }),
  });
};
