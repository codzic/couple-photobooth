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

// Fetch TURN credentials server-side so the Metered API key never
// appears in the frontend source code (visible to anyone via view-source).
const METERED_DOMAIN = process.env.METERED_DOMAIN || 'codzic.metered.live';
const METERED_API_KEY = process.env.METERED_API_KEY || '1a1fb04d7950ec710a58a6bc9f220ff8e81c';

app.get('/api/turn-credentials', async (req, res) => {
  try {
    const url = `https://${METERED_DOMAIN}/api/v1/turn/credentials?apiKey=${METERED_API_KEY}`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Metered API responded with ${response.status}`);
    }
    const iceServers = await response.json();
    res.json({ iceServers });
  } catch (err) {
    console.error('Failed to fetch TURN credentials:', err.message);
    // Fall back to STUN-only; peers on friendly networks will still connect.
    res.json({ iceServers: [], fallback: true });
  }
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