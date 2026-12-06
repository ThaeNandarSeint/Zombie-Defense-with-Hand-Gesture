import { create } from 'zustand';
import { useGameStore } from '../stores/gameStore';
import type { ControlMode } from '../types/game';
import { PROTOCOL_VERSION, type PeerMessage, type ServerMessage } from './protocol';

export type NetStatus =
  /** No session. */
  | 'idle'
  | 'connecting'
  /** Host: room created, waiting for someone to join. */
  | 'waiting'
  | 'paired'
  /** Session ended (peer left / connection dropped); see `error`. */
  | 'closed'
  | 'error';

export type NetRole = 'host' | 'guest';

interface NetState {
  status: NetStatus;
  role: NetRole | null;
  code: string | null;
  peerName: string | null;
  /** Host: the guest said they're ready. */
  peerReady: boolean;
  /** Guest: we told the host we're ready, playing with this control mode. */
  readyWith: ControlMode | null;
  /** Guest: run number of the host's current game (tags its snapshots). */
  run: number;
  error: string | null;

  host: () => void;
  join: (code: string) => void;
  leave: () => void;
  setReady: (control: ControlMode | null) => void;
}

type Handler = (msg: PeerMessage) => void;

let ws: WebSocket | null = null;
const handlers = new Map<string, Set<Handler>>();

const IDLE = { status: 'idle', role: null, code: null, peerName: null, peerReady: false, readyWith: null, run: 0, error: null } as const;

export const useNet = create<NetState>()((set, get) => ({
  ...IDLE,
  host: () => connect('host', { t: 'host', v: PROTOCOL_VERSION }),
  join: (code) => connect('guest', { t: 'join', v: PROTOCOL_VERSION, code: code.trim().toUpperCase() }),
  leave: () => {
    const sock = ws;
    ws = null;
    sock?.close(1000, 'Left');
    set({ ...IDLE });
  },
  setReady: (control) => {
    set({ readyWith: control });
    if (get().role === 'guest') net.send({ t: 'ready', ready: control !== null });
  },
}));

function connect(role: NetRole, hello: object): void {
  useNet.getState().leave();
  useNet.setState({ status: 'connecting', role, error: null });
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const sock = new WebSocket(`${proto}://${location.host}/api/mp`);
  ws = sock;
  let leftReason: string | null = null;

  sock.onopen = () => sock.send(JSON.stringify(hello));
  sock.onmessage = (ev) => {
    if (typeof ev.data !== 'string') return;
    let msg: ServerMessage | PeerMessage;
    try {
      msg = JSON.parse(ev.data) as ServerMessage | PeerMessage;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    switch (msg.t) {
      case 'hosted':
        useNet.setState({ status: 'waiting', code: msg.code });
        return;
      case 'joined':
        useNet.setState({ status: 'paired', code: msg.code, peerName: msg.peer });
        return;
      case 'peer_joined':
        useNet.setState({ status: 'paired', peerName: msg.peer, peerReady: false });
        net.send({ t: 'lobby', mode: useGameStore.getState().mode });
        return;
      case 'peer_left':
        leftReason = role === 'host' ? 'Your teammate left the game.' : 'The host left the game.';
        return;
      case 'error':
        // Before pairing an error means the request failed; stay connected only while hosting.
        if (useNet.getState().status !== 'paired') useNet.setState({ status: 'error', error: msg.message });
        return;
    }
    onPeerMessage(msg);
  };
  sock.onclose = () => {
    if (ws !== sock) return; // replaced or left on purpose
    ws = null;
    const s = useNet.getState();
    if (s.status === 'error') return;
    useNet.setState({
      status: s.status === 'paired' || s.status === 'waiting' ? 'closed' : 'error',
      error: leftReason ?? (s.status === 'connecting' ? 'Couldn’t reach the game server. Is it running?' : 'Connection to the game server was lost.'),
      peerReady: false,
    });
  };
}

/** Lobby messages are handled here; game messages go to whoever subscribed (the engine). */
function onPeerMessage(msg: PeerMessage): void {
  const role = useNet.getState().role;
  if (role === 'host' && msg.t === 'ready') {
    useNet.setState({ peerReady: !!msg.ready });
  } else if (role === 'guest' && msg.t === 'lobby') {
    useGameStore.getState().setMode(msg.mode);
  } else if (role === 'guest' && msg.t === 'start') {
    const control = useNet.getState().readyWith;
    if (!control) return; // not ready: the host shouldn't have started
    useNet.setState({ run: msg.run });
    const game = useGameStore.getState();
    game.setMode(msg.mode);
    if (game.screen === 'playing' || game.screen === 'gameover') game.restart();
    else game.startGame(control);
  }
  handlers.get(msg.t)?.forEach((fn) => {
    try {
      fn(msg);
    } catch (err) {
      console.error('[net] handler failed', err);
    }
  });
}

// Host: keep the guest's lobby showing the mode that will be played.
useGameStore.subscribe((s, prev) => {
  const n = useNet.getState();
  if (s.mode !== prev.mode && n.role === 'host' && n.status === 'paired') net.send({ t: 'lobby', mode: s.mode });
});

export const net = {
  get connected(): boolean {
    return ws?.readyState === WebSocket.OPEN && useNet.getState().status === 'paired';
  },

  send(msg: PeerMessage): void {
    if (this.connected) ws!.send(JSON.stringify(msg));
  },

  /** Pre-serialised message (the host rounds snapshot numbers while stringifying). */
  sendRaw(json: string): void {
    if (this.connected) ws!.send(json);
  },

  /** Bytes queued but not yet sent; the host skips snapshots when the link is congested. */
  get buffered(): number {
    return ws?.bufferedAmount ?? 0;
  },

  on<T extends PeerMessage['t']>(type: T, fn: (msg: Extract<PeerMessage, { t: T }>) => void): () => void {
    let set = handlers.get(type);
    if (!set) handlers.set(type, (set = new Set()));
    const h = fn as Handler;
    set.add(h);
    return () => set.delete(h);
  },
};
