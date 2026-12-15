const path = require('path');
const dotenv = require('dotenv');
const { DEFAULT_BCRYPT_SALT_ROUNDS, AUTH_RATE_LIMIT } = require('../utils/constants');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProduction = NODE_ENV === 'production';

if (NODE_ENV !== 'test' && !process.env.MONGO_URI) {
  throw new Error('Missing required environment variable: MONGO_URI');
}

if (isProduction) {
  const required = ['MONGO_URI', 'JWT_SECRET', 'CLIENT_URL'];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
  }
}

const PORT = Number.parseInt(process.env.PORT, 10) || 5000;
const MONGO_URI = process.env.MONGO_URI;
const JWT_SECRET = process.env.JWT_SECRET || 'marketpulse_dev_secret_change_in_production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const parsedSaltRounds = Number.parseInt(process.env.BCRYPT_SALT_ROUNDS, 10);
const BCRYPT_SALT_ROUNDS =
  Number.isInteger(parsedSaltRounds) && parsedSaltRounds >= 4
    ? parsedSaltRounds
    : DEFAULT_BCRYPT_SALT_ROUNDS;

const parsedRateWindow = Number.parseInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS, 10);
const AUTH_RATE_LIMIT_WINDOW_MS =
  Number.isInteger(parsedRateWindow) && parsedRateWindow > 0
    ? parsedRateWindow
    : AUTH_RATE_LIMIT.WINDOW_MS;

const parsedRateMax = Number.parseInt(process.env.AUTH_RATE_LIMIT_MAX, 10);
const AUTH_RATE_LIMIT_MAX =
  Number.isInteger(parsedRateMax) && parsedRateMax > 0
    ? parsedRateMax
    : AUTH_RATE_LIMIT.MAX_REQUESTS;

const INTENT_RECENCY_DECAY_ENABLED =
  String(process.env.INTENT_RECENCY_DECAY_ENABLED || 'false').toLowerCase() === 'true';

if (!isProduction && !process.env.JWT_SECRET && NODE_ENV !== 'test') {
  console.warn('[env] JWT_SECRET is not set in backend/.env; using development fallback secret.');
}

module.exports = {
  NODE_ENV,
  isProduction,
  PORT,
  MONGO_URI,
  JWT_SECRET,
  JWT_EXPIRES_IN,
  CLIENT_URL,
  BCRYPT_SALT_ROUNDS,
  AUTH_RATE_LIMIT_WINDOW_MS,
  AUTH_RATE_LIMIT_MAX,
  INTENT_RECENCY_DECAY_ENABLED,
};
