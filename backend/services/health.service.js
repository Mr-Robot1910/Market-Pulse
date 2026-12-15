const mongoose = require('mongoose');
const env = require('../config/env');

const READY_STATE_MAP = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

/**
 * Gather runtime and database health metadata.
 * @returns {object}
 */
function getHealthStatus() {
  const readyState = mongoose.connection.readyState;

  return {
    status: 'ok',
    service: 'MarketPulse API',
    environment: env.NODE_ENV,
    database: READY_STATE_MAP[readyState] || 'unknown',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}

module.exports = {
  getHealthStatus,
};
