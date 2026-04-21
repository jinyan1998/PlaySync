export type SyncMessage =
  | { type: 'join'; roomId: string; clientId: string }
  | { type: 'joined'; roomId: string; clientId: string; peerCount: number }
  | { type: 'peer-joined'; clientId: string; peerCount: number }
  | { type: 'peer-left'; clientId: string; peerCount: number }
  | { type: 'play'; currentTime: number; from?: string }
  | { type: 'pause'; from?: string }
  | { type: 'seek'; currentTime: number; from?: string }
  | { type: 'sync-request'; from?: string }
  | { type: 'sync-response'; currentTime?: number; playing?: boolean; from?: string }
  | { type: 'peer-status'; connected: boolean; peerCount: number };

export type OutgoingMessage =
  | { type: 'join'; roomId: string; clientId: string }
  | { type: 'play'; currentTime: number }
  | { type: 'pause' }
  | { type: 'seek'; currentTime: number }
  | { type: 'sync-request' }
  | { type: 'sync-response'; currentTime: number; playing: boolean };

export interface ConnectionState {
  connected: boolean;
  roomId: string | null;
  clientId: string;
  peerCount: number;
}

export const MESSAGE_TYPES = {
  JOIN: 'join',
  JOINED: 'joined',
  PEER_JOINED: 'peer-joined',
  PEER_LEFT: 'peer-left',
  PLAY: 'play',
  PAUSE: 'pause',
  SEEK: 'seek',
  SYNC_REQUEST: 'sync-request',
  SYNC_RESPONSE: 'sync-response',
  PEER_STATUS: 'peer-status',
} as const;
