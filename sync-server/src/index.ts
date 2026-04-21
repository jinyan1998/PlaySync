import { WebSocketServer, WebSocket } from 'ws';

const PORT = 8765;

interface RoomClient {
  ws: WebSocket;
  clientId: string;
}

const rooms = new Map<string, Set<RoomClient>>();

function broadcast(roomId: string, message: object, excludeClientId?: string) {
  const clients = rooms.get(roomId);
  if (!clients) {
    console.log(`[SERVER] Broadcast: room ${roomId} not found`);
    return;
  }

  const data = JSON.stringify(message);
  console.log(`[SERVER] Broadcast to room ${roomId}, excluding ${excludeClientId || 'none'}, ${clients.size} clients total`);
  for (const client of clients) {
    const excluded = client.clientId === excludeClientId;
    const open = client.ws.readyState === WebSocket.OPEN;
    console.log(`[SERVER]   -> ${client.clientId} (excluded: ${excluded}, open: ${open})`);
    if (!excluded && open) {
      client.ws.send(data);
    }
  }
}

function handleMessage(ws: WebSocket, data: string, client: RoomClient) {
  let msg: { type: string; [key: string]: unknown };
  try {
    msg = JSON.parse(data);
  } catch {
    return;
  }

  console.log(`[SERVER] Received: ${msg.type} from ${client.clientId || '(unknown)'}`);

  switch (msg.type) {
    case 'join': {
      const roomId = msg.roomId as string;
      const clientId = msg.clientId as string;
      client.clientId = clientId;

      if (!rooms.has(roomId)) {
        rooms.set(roomId, new Set());
      }
      const clients = rooms.get(roomId)!;
      clients.add(client);
      const peerCount = clients.size;

      ws.send(JSON.stringify({ type: 'joined', roomId, clientId, peerCount }));
      console.log(`[SERVER] Sent: joined to ${clientId}, room=${roomId}`);
      console.log(`[SERVER] Room ${roomId} now has ${peerCount} clients`);
      if (peerCount > 1) {
        broadcast(roomId, { type: 'peer-joined', clientId, peerCount }, clientId);
        console.log(`[SERVER] Broadcasted: peer-joined ${clientId} to others in room ${roomId}`);
      } else {
        console.log(`[SERVER] No other peers in room ${roomId}, skipping peer-joined broadcast`);
      }
      break;
    }

    case 'play': {
      const room = Array.from(rooms.entries()).find(([, cs]) => cs.has(client));
      if (room) {
        broadcast(room[0], { type: 'play', currentTime: msg.currentTime, from: client.clientId }, client.clientId);
      }
      break;
    }

    case 'pause': {
      const room = Array.from(rooms.entries()).find(([, cs]) => cs.has(client));
      if (room) {
        broadcast(room[0], { type: 'pause', from: client.clientId }, client.clientId);
      }
      break;
    }

    case 'seek': {
      const room = Array.from(rooms.entries()).find(([, cs]) => cs.has(client));
      if (room) {
        broadcast(room[0], { type: 'seek', currentTime: msg.currentTime, from: client.clientId }, client.clientId);
      }
      break;
    }

    case 'sync-request': {
      // Forward sync-request to other peers (who will respond with their status)
      const room = Array.from(rooms.entries()).find(([, cs]) => cs.has(client));
      if (room) {
        console.log(`[SERVER] Forwarding sync-request from ${client.clientId} to peers in room ${room[0]}`);
        broadcast(room[0], { type: 'sync-request', from: client.clientId }, client.clientId);
      }
      break;
    }

    case 'sync-response': {
      const room = Array.from(rooms.entries()).find(([, cs]) => cs.has(client));
      if (room) {
        console.log(`[SERVER] Forwarding sync-response from ${client.clientId}: time=${msg.currentTime}, playing=${msg.playing}`);
        broadcast(room[0], {
          type: 'sync-response',
          currentTime: msg.currentTime,
          playing: msg.playing,
          from: client.clientId
        }, client.clientId);
      }
      break;
    }
  }
}

function removeClient(client: RoomClient) {
  for (const [roomId, clients] of rooms.entries()) {
    if (clients.has(client)) {
      clients.delete(client);
      broadcast(roomId, { type: 'peer-left', clientId: client.clientId, peerCount: clients.size });
      if (clients.size === 0) {
        rooms.delete(roomId);
      }
      break;
    }
  }
}

const wss = new WebSocketServer({ port: PORT });

wss.on('connection', (ws) => {
  const client: RoomClient = { ws, clientId: '' };

  ws.on('message', (data) => handleMessage(ws, data.toString(), client));

  ws.on('close', () => removeClient(client));

  ws.on('error', () => removeClient(client));
});

console.log(`SyncPlay server running on ws://0.0.0.0:${PORT}`);
