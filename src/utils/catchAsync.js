// Wraps an async route handler so rejected promises go to the error middleware
module.exports = (fn) => (req, res, next) => fn(req, res, next).catch(next);
