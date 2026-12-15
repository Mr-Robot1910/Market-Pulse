/**
 * Wrap an async Express route handler so rejected promises forward to next(err).
 * @param {Function} fn
 * @returns {Function}
 */
function asyncHandler(fn) {
  return function wrappedAsyncHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
