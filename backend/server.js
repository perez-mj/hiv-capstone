// backend/server.js
require('dotenv').config();
const app = require('./app');
const db = require('./models');
const http = require('http');
const socketIO = require('socket.io');
const jwt = require('jsonwebtoken');
const reminderScheduler = require('./services/reminderScheduler');
const socketService = require('./services/socketService');

const server = http.createServer(app);
const io = socketIO(server, {
    cors: {
        origin: process.env.CORS_ORIGIN?.split(',') || '*',
        credentials: true
    }
});

socketService.initialize(io);

// Attach user if a valid JWT is present; allow anonymous (kiosk still works).
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) {
    socket.user = null;
    return next();
  }
  try {
    socket.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (err) {
    socket.user = null;
    next();
  }
});

io.on('connection', (socket) => {
  console.log('New client connected:', socket.id, 'role:', socket.user?.role || 'anonymous');

  // ---------- existing queue rooms ----------
  socket.on('join-queue', (office) => {
    socket.join(`queue-${office}`);
    console.log(`Client ${socket.id} joined queue-${office}`);
  });
  socket.on('leave-queue', (office) => {
    socket.leave(`queue-${office}`);
    console.log(`Client ${socket.id} left queue-${office}`);
  });

  // ---------- announcements (role-gated) ----------
  socket.on('join-announcements', () => {
    if (!socket.user) return;
    if (socket.user.role === 'patient') socket.join('announcements-patients');
    else if (['staff', 'admin'].includes(socket.user.role)) socket.join('announcements-staff');
  });

  // ---------- patient room (patient must match their own row) ----------
  socket.on('join-patient', async (patientId) => {
    if (!socket.user) return;
    if (socket.user.role === 'patient') {
      try {
        const patient = await db.Patient.findOne({
          where: { user_id: socket.user.user_id },
          attributes: ['id'],
        });
        if (patient && patient.id === parseInt(patientId, 10)) {
          socket.join(`patient-${patientId}`);
        } else {
          socket.emit('error', { message: 'Forbidden' });
        }
      } catch {
        socket.emit('error', { message: 'Lookup failed' });
      }
    } else if (['staff', 'admin'].includes(socket.user.role)) {
      socket.join(`patient-${patientId}`);
    }
  });

  socket.on('leave-patient', (patientId) => {
    socket.leave(`patient-${patientId}`);
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});


const PORT = process.env.PORT;

function onServerReady() {
  console.log(`Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV}`);
  reminderScheduler.start();
}

async function initializeDatabase() {
  try {
    if (process.env.NODE_ENV === 'production') {
      console.log('Production mode: Skipping auto-sync, using migrations');
      await db.sequelize.authenticate();
      console.log('Database connection established successfully.');
    } else {
      console.log('Development mode: Syncing database...');
      try {
        await db.sequelize.sync({ alter: false });
        console.log('Database synced successfully (without alter).');
      } catch (syncError) {
        console.error('Sync without alter failed:', syncError.message);
        console.log('Attempting to sync with alter...');
        await db.sequelize.sync({ alter: true });
        console.log('Database synced successfully (with alter).');
      }
    }
    server.listen(PORT, onServerReady);
  } catch (error) {
    console.error('Unable to sync database:', error);
    console.log('Starting server despite sync issues...');
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT} (with potential database issues)`);
    });
  }
}

process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down...');
  reminderScheduler.stop();
  server.close(() => process.exit(0));
});
process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down...');
  reminderScheduler.stop();
  server.close(() => process.exit(0));
});

initializeDatabase();