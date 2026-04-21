import type { SyncMessage, OutgoingMessage } from '../shared/types';

let ws: WebSocket | null = null;
let roomId: string | null = null;
let clientId = '';
let syncInterval: ReturnType<typeof setInterval> | null = null;
let isConnected = false;
let peerCount = 0;
let connectedTabId: number | null = null;

const SYNC_INTERVAL_MS = 10000;
const SYNC_THRESHOLD_SEC = 1;

const MESSAGE_TYPES = {
  JOIN: 'join',
  JOINED: 'joined',
  PEER_JOINED: 'peer-joined',
  PEER_LEFT: 'peer-left',
  PLAY: 'play',
  PAUSE: 'pause',
  SEEK: 'seek',
  SYNC_REQUEST: 'sync-request',
  SYNC_RESPONSE: 'sync-response',
} as const;

type PopupState = {
  connected: boolean;
  roomId: string | null;
  peerCount: number;
};

type VideoStateResponse = {
  currentTime: number;
  playing: boolean;
};

type MessageSenderLike = {
  tab?: {
    id?: number;
  };
};

function send(message: OutgoingMessage) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

function sendToContent(message: object, callback?: (response: unknown) => void) {
  if (connectedTabId == null) {
    console.log('[SW] No connected tab for message:', message);
    return;
  }

  chrome.tabs.sendMessage(connectedTabId, message, (response) => {
    if (chrome.runtime.lastError) {
      console.log('[SW] sendToContent failed:', chrome.runtime.lastError.message);
      return;
    }

    if (callback) {
      callback(response);
    }
  });
}

function notifyPopup(state: PopupState) {
  try {
    chrome.runtime.sendMessage(
      {
        type: 'connection-status',
        ...state,
        clientId,
      },
      () => {
        if (chrome.runtime.lastError) {
          console.log('[SW] notifyPopup ignored:', chrome.runtime.lastError.message);
        }
      }
    );
  } catch (error) {
    console.log('[SW] notifyPopup error:', error);
  }
}

function startSyncTimer() {
  stopSyncTimer();
  syncInterval = setInterval(() => {
    send({ type: MESSAGE_TYPES.SYNC_REQUEST });
  }, SYNC_INTERVAL_MS);
}

function stopSyncTimer() {
  if (syncInterval) {
    clearInterval(syncInterval);
    syncInterval = null;
  }
}

function resetConnectionState() {
  isConnected = false;
  roomId = null;
  peerCount = 0;
  connectedTabId = null;
}

function isControlledTab(sender: MessageSenderLike): boolean {
  return sender.tab?.id != null && sender.tab.id === connectedTabId;
}

function handleMessage(event: MessageEvent) {
  let msg: SyncMessage;

  try {
    msg = JSON.parse(event.data);
  } catch {
    return;
  }

  console.log('[SW] WS received:', msg.type, 'from:', (msg as { from?: string }).from);

  switch (msg.type) {
    case MESSAGE_TYPES.JOINED:
      isConnected = true;
      peerCount = msg.peerCount;
      notifyPopup({ connected: true, roomId, peerCount });
      break;

    case MESSAGE_TYPES.PEER_JOINED:
      peerCount = msg.peerCount;
      notifyPopup({ connected: true, roomId, peerCount });
      send({ type: MESSAGE_TYPES.SYNC_REQUEST });
      break;

    case MESSAGE_TYPES.PEER_LEFT:
      peerCount = msg.peerCount;
      notifyPopup({ connected: true, roomId, peerCount });
      break;

    case MESSAGE_TYPES.PLAY:
      sendToContent({ type: 'play', currentTime: msg.currentTime });
      break;

    case MESSAGE_TYPES.PAUSE:
      sendToContent({ type: 'pause' });
      break;

    case MESSAGE_TYPES.SEEK:
      sendToContent({ type: 'seek', currentTime: msg.currentTime });
      break;

    case MESSAGE_TYPES.SYNC_RESPONSE:
      if (msg.currentTime !== undefined && msg.playing !== undefined) {
        sendToContent({
          type: 'check-sync',
          peerTime: msg.currentTime,
          peerPlaying: msg.playing,
          threshold: SYNC_THRESHOLD_SEC,
        });
      }
      break;

    case MESSAGE_TYPES.SYNC_REQUEST:
      sendToContent({ type: 'get-video-state' }, (response) => {
        if (!response || typeof response !== 'object') {
          return;
        }

        const state = response as VideoStateResponse;
        send({
          type: 'sync-response',
          currentTime: state.currentTime,
          playing: state.playing,
        });
      });
      break;
  }
}

function connect(serverUrl: string, room: string, client: string, tabId: number) {
  if (ws) {
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
    ws.onerror = null;
    ws.close();
    ws = null;
  }

  stopSyncTimer();
  resetConnectionState();

  clientId = client;
  roomId = room;
  connectedTabId = tabId;

  const socket = new WebSocket(serverUrl);
  ws = socket;

  socket.onopen = () => {
    send({ type: MESSAGE_TYPES.JOIN, roomId: room, clientId: client });
    startSyncTimer();
  };

  socket.onmessage = handleMessage;

  socket.onclose = () => {
    if (ws !== socket) {
      return;
    }

    stopSyncTimer();
    ws = null;
    resetConnectionState();
    notifyPopup({ connected: false, roomId: null, peerCount: 0 });
  };

  socket.onerror = () => {
    socket.close();
  };
}

function disconnect() {
  stopSyncTimer();

  if (ws) {
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
    ws.onerror = null;
    ws.close();
    ws = null;
  }

  resetConnectionState();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'connect': {
      const { serverUrl, roomId: room, clientId: client, tabId } = message;

      if (typeof tabId !== 'number') {
        sendResponse({ success: false, error: 'No active tab selected.' });
        break;
      }

      connect(serverUrl, room, client, tabId);
      sendResponse({ success: true });
      break;
    }

    case 'disconnect':
      disconnect();
      sendResponse({ success: true });
      break;

    case 'play':
    case 'pause':
    case 'seek':
      if (isControlledTab(sender as MessageSenderLike)) {
        send(message as OutgoingMessage);
      }
      break;

    case 'sync-response':
      if (isControlledTab(sender as MessageSenderLike)) {
        send(message as OutgoingMessage);
      }
      break;

    case 'video-state':
      if (isControlledTab(sender as MessageSenderLike)) {
        send({
          type: 'sync-response',
          currentTime: message.currentTime,
          playing: message.playing,
        });
      }
      break;

    case 'get-status':
      sendResponse({
        connected: isConnected,
        roomId,
        clientId,
        peerCount,
      });
      break;
  }

  return true;
});
