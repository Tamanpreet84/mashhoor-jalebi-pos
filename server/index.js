import http from 'node:http';
import { Server as SocketServer } from 'socket.io';
import { createApp } from './app.js';
import { verifyToken } from './middleware/auth.js';
import { attachSocketServer } from './services/realtime.js';

const PORT = Number(process.env.PORT || 4000);

const app = await createApp();
const server = http.createServer(app);

const io = new SocketServer(server, {
  cors: { origin: true, credentials: true },
});

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (token) {
    const payload = verifyToken(token);
    if (payload) {
      socket.user = payload;
    }
  }
  next();
});

io.on('connection', (socket) => {
  if (socket.user?.scope === 'staff' && !socket.user.must_change_password) {
    socket.join('staff');
  } else if (socket.user?.scope === 'customer') {
    socket.join(`customer:${socket.user.id}`);
  }
});

attachSocketServer(io);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Mashhoor Jalebi Platform server running at http://localhost:${PORT}`);
});
