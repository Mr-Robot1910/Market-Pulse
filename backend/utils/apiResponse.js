/**
 * Send a standardized success JSON response.
 * @param {import('express').Response} res
 * @param {object} [options]
 * @param {number} [options.statusCode=200]
 * @param {*} [options.data=null]
 * @param {string} [options.message='Success']
 * @param {object} [options.meta]
 */
function sendSuccess(res, { statusCode = 200, data = null, message = 'Success', meta } = {}) {
  const payload = {
    success: true,
    message,
    data,
  };

  if (meta !== undefined) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}

/**
 * Send a standardized error JSON response.
 * @param {import('express').Response} res
 * @param {object} [options]
 * @param {number} [options.statusCode=500]
 * @param {string} [options.message='Internal server error']
 * @param {*} [options.details]
 */
function sendError(res, { statusCode = 500, message = 'Internal server error', details } = {}) {
  const payload = {
    success: false,
    message,
  };

  if (details !== undefined && details !== null) {
    payload.details = details;
  }

  return res.status(statusCode).json(payload);
}

module.exports = {
  sendSuccess,
  sendError,
};
