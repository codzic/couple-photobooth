const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, 'public')));

// Room registry: roomId -> array of ws clients (max 2)
const rooms = new Map();

function generateRoomId() {
  return crypto.randomBytes(3).toString('hex'); // short 6-char code
}

app.get('/api/create-room', (req, res) => {
  let roomId = generateRoomId();
  while (rooms.has(roomId)) roomId = generateRoomId();
  rooms.set(roomId, []);
  res.json({ roomId });
});

wss.on('connection', (ws) => {
  ws.roomId = null;

  ws.on('message', (message) => {
    let data;
    try {
      data = JSON.parse(message);
    } catch (e) {
      return;
    }

    if (data.type === 'join') {
      const { roomId } = data;
      if (!rooms.has(roomId)) {
        rooms.set(roomId, []);
      }
      const clients = rooms.get(roomId);

      if (clients.length >= 2) {
        ws.send(JSON.stringify({ type: 'room-full' }));
        return;
      }

      clients.push(ws);
      ws.roomId = roomId;
      const isInitiator = clients.length === 1;

      ws.send(JSON.stringify({ type: 'joined', isInitiator, roomId }));

      // Notify the other peer that someone joined
      if (clients.length === 2) {
        clients.forEach((client) => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: 'peer-joined' }));
          }
        });
      }
      return;
    }

    // Relay signaling messages (offer, answer, ice-candidate, capture-sync)
    if (['offer', 'answer', 'ice-candidate', 'capture-request', 'capture-ready'].includes(data.type)) {
      const clients = rooms.get(ws.roomId) || [];
      clients.forEach((client) => {
        if (client !== ws && client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify(data));
        }
      });
    }
  });

  ws.on('close', () => {
    if (ws.roomId && rooms.has(ws.roomId)) {
      const clients = rooms.get(ws.roomId).filter((c) => c !== ws);
      if (clients.length === 0) {
        rooms.delete(ws.roomId);
      } else {
        rooms.set(ws.roomId, clients);
        clients.forEach((client) => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: 'peer-left' }));
          }
        });
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Photobooth server running on port ${PORT}`);
});
