const { Server } = require('socket.io');
const env = require('./env');

let ioInstance = null;

/**
 * Initialize Socket.IO on the shared HTTP server.
 * Room subscriptions and JWT socket authentication are wired in Stage 9.
 * @param {import('http').Server} httpServer
 * @returns {Server}
 */
function initSocket(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_URL,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  ioInstance.on('connection', (socket) => {
    if (env.NODE_ENV !== 'test') {
      console.log(`[socket] Client connected: ${socket.id}`);
    }

    socket.on('disconnect', (reason) => {
      if (env.NODE_ENV !== 'test') {
        console.log(`[socket] Client disconnected: ${socket.id} (${reason})`);
      }
    });
  });

  return ioInstance;
}

/**
 * Return the active Socket.IO server instance.
 * @returns {Server}
 */
function getIO() {
  if (!ioInstance) {
    throw new Error('Socket.IO has not been initialized. Call initSocket(httpServer) first.');
  }
  return ioInstance;
}

module.exports = {
  initSocket,
  getIO,
};
