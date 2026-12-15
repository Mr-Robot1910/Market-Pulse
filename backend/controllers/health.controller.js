const healthService = require('../services/health.service');
const { sendSuccess } = require('../utils/apiResponse');

/**
 * GET /api/health
 */
function getHealth(_req, res) {
  const health = healthService.getHealthStatus();
  return sendSuccess(res, {
    statusCode: 200,
    data: health,
    message: 'MarketPulse API is healthy',
  });
}

module.exports = {
  getHealth,
};
