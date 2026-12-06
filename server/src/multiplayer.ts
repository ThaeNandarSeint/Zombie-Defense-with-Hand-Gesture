import { randomInt } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { z } from 'zod';
import { findSessionUser, SESSION_COOKIE } from './auth/sessions.js';

/**
 * Online co-op relay. The host's browser runs the game; this server only pairs
 * two sockets by room code and then forwards their messages to each other
 * verbatim. It never inspects game traffic beyond size and rate limits.
 *
 * Before pairing, clients send small JSON control messages:
 *   { t: 'host', v }          -> { t: 'hosted', code }
 *   { t: 'join', code, v }    -> joiner { t: 'joined', code, peer }, host { t: 'peer_joined', peer }
 * After pairing everything is relayed. When either side disconnects the other
 * gets { t: 'peer_left' } and is closed: a room never outlives its pair.
 */

export const MP_PATH = '/api/mp';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 5;
const MAX_PAYLOAD = 256 * 1024;
const MAX_ROOMS = 1000;
const MAX_SOCKETS_PER_IP = 8;
const MAX_FAILED_JOINS = 10;
/** Relayed bytes allowed per socket per window (snapshots are ~5-20 KB at 20 Hz). */
const RATE_WINDOW_MS = 5000;
const RATE_MAX_BYTES = 6 * 1024 * 1024;
const HEARTBEAT_MS = 20_000;
/** A host waiting alone gives up after this long. */
const LOBBY_TTL_MS = 15 * 60_000;

const controlSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('host'), v: z.string().max(32) }),
  z.object({ t: z.literal('join'), v: z.string().max(32), code: z.string().trim().toUpperCase().length(CODE_LENGTH) }),
]);

interface Peer {
  ws: WebSocket;
  ip: string;
  name: string;
  room: Room | null;
  alive: boolean;
  failedJoins: number;
  windowStart: number;
  windowBytes: number;
}

interface Room {
  code: string;
  version: string;
  host: Peer;
  guest: Peer | null;
  timer: NodeJS.Timeout;
}

const rooms = new Map<string, Room>();
const socketsPerIp = new Map<string, number>();

function send(ws: WebSocket, msg: object): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function newCode(): string | null {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
  return null;
}

function closeRoom(room: Room, leaver: Peer | null): void {
  clearTimeout(room.timer);
  rooms.delete(room.code);
  for (const p of [room.host, room.guest]) {
    if (!p || p === leaver) continue;
    p.room = null;
    send(p.ws, { t: 'peer_left' });
    p.ws.close(1000, 'Room closed');
  }
}

function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Browsers always send Origin on WebSocket upgrades; only accept our own page. */
function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

/** Mirrors Express's default 'trust proxy: loopback': only a local reverse proxy may set X-Forwarded-For. */
function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  const remote = req.socket.remoteAddress ?? 'unknown';
  const fwd = req.headers['x-forwarded-for'];
  const loopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  if ((trustProxy || loopback) && typeof fwd === 'string') return fwd.split(',')[0]!.trim();
  return remote;
}

function reject(socket: Duplex, status: number, text: string): void {
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

function handleControl(peer: Peer, data: RawData): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data.toString());
  } catch {
    send(peer.ws, { t: 'error', message: 'Malformed message' });
    return;
  }
  const result = controlSchema.safeParse(parsed);
  if (!result.success) {
    send(peer.ws, { t: 'error', message: 'Unknown request' });
    return;
  }
  const msg = result.data;

  if (msg.t === 'host') {
    if (rooms.size >= MAX_ROOMS) {
      send(peer.ws, { t: 'error', message: 'The server is full right now – try again in a minute.' });
      return;
    }
    const code = newCode();
    if (!code) {
      send(peer.ws, { t: 'error', message: 'Could not create a room – try again.' });
      return;
    }
    const room: Room = {
      code,
      version: msg.v,
      host: peer,
      guest: null,
      timer: setTimeout(() => {
        if (!room.guest) {
          send(peer.ws, { t: 'error', message: 'Nobody joined in time – host a new game to try again.' });
          closeRoom(room, null);
          peer.ws.close(1000, 'Lobby expired');
        }
      }, LOBBY_TTL_MS),
    };
    rooms.set(code, room);
    peer.room = room;
    send(peer.ws, { t: 'hosted', code });
    return;
  }

  const room = rooms.get(msg.code);
  if (!room || room.guest) {
    send(peer.ws, { t: 'error', message: room ? 'That game is already full.' : 'No game with that code – check it and try again.' });
    if (++peer.failedJoins >= MAX_FAILED_JOINS) peer.ws.close(1008, 'Too many attempts');
    return;
  }
  if (room.version !== msg.v) {
    send(peer.ws, { t: 'error', message: 'You and the host are on different versions of the game – both refresh the page.' });
    return;
  }
  room.guest = peer;
  peer.room = room;
  clearTimeout(room.timer);
  send(peer.ws, { t: 'joined', code: room.code, peer: room.host.name });
  send(room.host.ws, { t: 'peer_joined', peer: peer.name });
}

export function attachMultiplayer(server: Server, opts: { trustProxy: boolean }): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD, perMessageDeflate: true });

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname !== MP_PATH) return; // not ours (e.g. Vite HMR in some setups)
    if (!sameOrigin(req)) return reject(socket, 403, 'Forbidden');
    const ip = clientIp(req, opts.trustProxy);
    if ((socketsPerIp.get(ip) ?? 0) >= MAX_SOCKETS_PER_IP) return reject(socket, 429, 'Too Many Requests');
    socketsPerIp.set(ip, (socketsPerIp.get(ip) ?? 0) + 1);
    let counted = true;
    const release = () => {
      if (!counted) return;
      counted = false;
      const n = (socketsPerIp.get(ip) ?? 1) - 1;
      if (n <= 0) socketsPerIp.delete(ip);
      else socketsPerIp.set(ip, n);
    };
    socket.once('close', release);

    void (async () => {
      // Signed-in players show up under their username; everyone else is a guest.
      let name = 'Guest';
      const token = readCookie(req.headers.cookie, SESSION_COOKIE);
      if (token && token.length < 100) {
        try {
          name = (await findSessionUser(token))?.username ?? name;
        } catch {
          /* DB down: still let them play */
        }
      }
      if (socket.destroyed) return release();
      wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, ip, name, release));
    })();
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      const peer = peers.get(ws);
      if (!peer) continue;
      if (!peer.alive) {
        ws.terminate();
        continue;
      }
      peer.alive = false;
      ws.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();
  server.on('close', () => clearInterval(heartbeat));
}

const peers = new WeakMap<WebSocket, Peer>();

function onConnection(ws: WebSocket, ip: string, name: string, release: () => void): void {
  const peer: Peer = { ws, ip, name, room: null, alive: true, failedJoins: 0, windowStart: Date.now(), windowBytes: 0 };
  peers.set(ws, peer);
  ws.on('pong', () => {
    peer.alive = true;
  });

  ws.on('message', (data, isBinary) => {
    const size = Array.isArray(data) ? data.reduce((n, b) => n + b.length, 0) : (data as Buffer | ArrayBuffer).byteLength;
    const now = Date.now();
    if (now - peer.windowStart > RATE_WINDOW_MS) {
      peer.windowStart = now;
      peer.windowBytes = 0;
    }
    peer.windowBytes += size;
    if (peer.windowBytes > RATE_MAX_BYTES) {
      ws.close(1008, 'Rate limit exceeded');
      return;
    }

    const room = peer.room;
    const other = room ? (room.host === peer ? room.guest : room.host) : null;
    if (other) {
      // Paired: relay verbatim.
      if (other.ws.readyState === WebSocket.OPEN) other.ws.send(data, { binary: isBinary });
      return;
    }
    if (room) return; // host waiting for a guest: nothing to relay yet
    if (size > 1024) {
      ws.close(1009, 'Control message too large');
      return;
    }
    handleControl(peer, data);
  });

  ws.on('close', () => {
    release();
    if (peer.room) closeRoom(peer.room, peer);
    peer.room = null;
  });
  ws.on('error', () => ws.terminate());
}
