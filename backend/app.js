const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const env = require('./config/env');
const apiRoutes = require('./routes');
const { notFoundHandler, errorHandler } = require('./middleware/error.middleware');

/**
 * Create and configure the Express application without starting the network listener.
 * @returns {import('express').Express}
 */
function createApp() {
  const app = express();

  const clientCors = cors({
    origin: env.CLIENT_URL,
    credentials: true,
  });

  app.use(helmet());
  app.use((req, res, next) => {
    if (
      req.path === '/api/activities' &&
      (req.method === 'POST' || req.method === 'OPTIONS')
    ) {
      return next();
    }
    return clientCors(req, res, next);
  });
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  if (env.NODE_ENV !== 'test') {
    app.use(morgan(env.isProduction ? 'combined' : 'dev'));
  }

  // Serve the simulated jewellery ERP marketing site at /demo-site
  app.use('/demo-site', express.static(path.resolve(__dirname, '..', 'demo-site')));

  app.use('/api', apiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
