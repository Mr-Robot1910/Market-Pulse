const http = require('http');
const env = require('./config/env');
const { connectDB, ensureCompanyDomainIndex, disconnectDB } = require('./config/db');
const { initSocket } = require('./config/socket');
const createApp = require('./app');

async function startServer() {
  await connectDB();
  await ensureCompanyDomainIndex();

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocket(httpServer);

  httpServer.listen(env.PORT, () => {
    console.log(`[server] MarketPulse API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] ${signal} received; shutting down gracefully...`);
    httpServer.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('[server] Fatal startup error:', err.message);
  process.exit(1);
});
