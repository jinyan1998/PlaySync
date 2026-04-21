function generateRoomId(): string {
  return Math.random().toString(36).substring(2, 10).toUpperCase();
}

function generateClientId(): string {
  return Math.random().toString(36).substring(2, 10);
}

let currentClientId = generateClientId();

const serverInput = document.getElementById('serverUrl') as HTMLInputElement;
const roomInput = document.getElementById('roomId') as HTMLInputElement;
const createBtn = document.getElementById('createBtn') as HTMLButtonElement;
const joinBtn = document.getElementById('joinBtn') as HTMLButtonElement;
const disconnectBtn = document.getElementById('disconnectBtn') as HTMLButtonElement;
const statusDiv = document.getElementById('status') as HTMLDivElement;
const peerInfo = document.getElementById('peerInfo') as HTMLDivElement;

type ConnectResponse = {
  success?: boolean;
  error?: string;
};

type StatusResponse = {
  connected: boolean;
  roomId: string | null;
  peerCount: number;
  serverUrl?: string | null;
};

const SERVER_INPUT_STORAGE_KEY = 'syncplay.server_input';

function updateStatus(connected: boolean, currentRoomId: string | null, peerCount: number) {
  if (connected) {
    statusDiv.className = 'status connected';
    statusDiv.textContent = currentRoomId ? `Connected - Room: ${currentRoomId}` : 'Connected';
    createBtn.style.display = 'none';
    joinBtn.style.display = 'none';
    disconnectBtn.style.display = 'block';
    peerInfo.textContent = peerCount > 1 ? 'Peer connected' : 'Waiting for peer to join...';
    if (currentRoomId) {
      roomInput.value = currentRoomId;
    }
    return;
  }

  statusDiv.className = 'status disconnected';
  statusDiv.textContent = 'Disconnected';
  createBtn.style.display = 'block';
  joinBtn.style.display = 'block';
  disconnectBtn.style.display = 'none';
  peerInfo.textContent = '';
}

function formatServerUrlForInput(serverUrl: string): string {
  const trimmed = serverUrl.trim();
  if (!trimmed) {
    return '';
  }

  try {
    const parsed = new URL(
      trimmed.startsWith('ws://') || trimmed.startsWith('wss://') ? trimmed : `ws://${trimmed}`
    );
    const suffix =
      parsed.pathname !== '/' || parsed.search || parsed.hash
        ? `${parsed.pathname}${parsed.search}${parsed.hash}`
        : '';
    return `${parsed.host}${suffix}`;
  } catch {
    return trimmed
      .replace(/^wss?:\/\//, '')
      .replace(/\/$/, '');
  }
}

function saveServerInput(value: string) {
  const normalized = formatServerUrlForInput(value);
  if (!normalized) {
    return;
  }

  localStorage.setItem(SERVER_INPUT_STORAGE_KEY, normalized);
}

function loadServerInput(): string | null {
  const saved = localStorage.getItem(SERVER_INPUT_STORAGE_KEY);
  if (!saved) {
    return null;
  }

  return formatServerUrlForInput(saved);
}

function buildWsUrl(serverUrl: string): string {
  let rawUrl = serverUrl.trim();

  if (!rawUrl) {
    rawUrl = '127.0.0.1:8765';
  }

  if (!rawUrl.startsWith('ws://') && !rawUrl.startsWith('wss://')) {
    rawUrl = `ws://${rawUrl}`;
  }

  const url = new URL(rawUrl);
  if (!url.port) {
    url.port = url.protocol === 'wss:' ? '443' : '8765';
  }

  return url.toString();
}

function connectToRoom(roomId: string) {
  const serverUrl = buildWsUrl(serverInput.value);
  const displayServerUrl = formatServerUrlForInput(serverInput.value || serverUrl);
  serverInput.value = displayServerUrl;
  saveServerInput(displayServerUrl);

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tabId = tabs[0]?.id;

    if (typeof tabId !== 'number') {
      statusDiv.textContent = 'No active tab found';
      return;
    }

    statusDiv.className = 'status disconnected';
    statusDiv.textContent = `Connecting - Room: ${roomId}`;
    peerInfo.textContent = '';

    chrome.runtime.sendMessage(
      { type: 'connect', serverUrl, roomId, clientId: currentClientId, tabId },
      (response: ConnectResponse) => {
        if (response?.success) {
          return;
        }

        statusDiv.textContent = response?.error ?? 'Failed to connect';
      }
    );
  });
}

createBtn.addEventListener('click', () => {
  const roomId = generateRoomId();
  roomInput.value = roomId;
  connectToRoom(roomId);
});

joinBtn.addEventListener('click', () => {
  const roomId = roomInput.value.trim().toUpperCase();

  if (!roomId) {
    statusDiv.textContent = 'Please enter a Room ID';
    return;
  }

  connectToRoom(roomId);
});

disconnectBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'disconnect' }, () => {
    updateStatus(false, null, 0);
    roomInput.value = '';
  });
});

serverInput.addEventListener('input', () => {
  saveServerInput(serverInput.value);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'connection-status') {
    updateStatus(message.connected, message.roomId, message.peerCount);
    if (message.serverUrl) {
      const displayServerUrl = formatServerUrlForInput(message.serverUrl);
      serverInput.value = displayServerUrl;
      saveServerInput(displayServerUrl);
    }
    sendResponse({ received: true });
  }
  return true;
});

chrome.runtime.sendMessage({ type: 'get-status' }, (response: StatusResponse) => {
  if (response) {
    updateStatus(response.connected, response.roomId, response.peerCount ?? 0);
    if (response.roomId) {
      roomInput.value = response.roomId;
    }
    if (response.serverUrl) {
      const displayServerUrl = formatServerUrlForInput(response.serverUrl);
      serverInput.value = displayServerUrl;
      saveServerInput(displayServerUrl);
    }
  }
});

const savedServerInput = loadServerInput();
if (savedServerInput) {
  serverInput.value = savedServerInput;
} else if (!serverInput.value) {
  serverInput.value = '127.0.0.1:8765';
}
