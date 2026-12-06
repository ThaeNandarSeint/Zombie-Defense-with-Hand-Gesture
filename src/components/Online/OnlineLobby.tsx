import { useState } from 'react';
import { GAME_MODES } from '../../game/config/gameModes';
import { useNet } from '../../net/session';
import { useGameStore } from '../../stores/gameStore';
import type { ControlMode } from '../../types/game';

/**
 * Online co-op lobby: host a game (get a code) or join one with a code. Once
 * paired, the guest marks ready and the host starts (see useStartGame).
 */
export function OnlineLobby() {
  const net = useNet();
  const mode = GAME_MODES[useGameStore((s) => s.mode)];
  const [code, setCode] = useState('');

  const busy = net.status === 'connecting';

  if (net.status === 'waiting') {
    return (
      <div className="panel mx-auto flex w-full max-w-4xl flex-col items-center gap-2 p-5 text-center">
        <div className="text-xs uppercase tracking-widest text-gray-500">Your game code</div>
        <div className="select-all font-mono text-5xl font-extrabold tracking-[0.3em] text-toxic">{net.code}</div>
        <p className="text-sm text-gray-400">
          Send this code to your friend. They open the game, choose <b>🌐 Online</b> and join with it. Waiting for them…
        </p>
        <button className="btn btn-ghost mt-1" onClick={net.leave}>
          Cancel
        </button>
      </div>
    );
  }

  if (net.status === 'paired') {
    const host = net.role === 'host';
    return (
      <div className="panel mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <div className="text-xs uppercase tracking-widest text-gray-500">{host ? 'Your teammate' : 'Hosted by'}</div>
          <div className="text-xl font-extrabold text-white">
            🌐 {net.peerName ?? 'Guest'} <span className="text-sm font-normal text-gray-400">· room {net.code}</span>
          </div>
        </div>
        <div className="text-sm">
          {host ? (
            net.peerReady ? (
              <span className="font-bold text-toxic">✓ Teammate is ready – pick how you play and start!</span>
            ) : (
              <span className="text-gray-400">Waiting for your teammate to get ready…</span>
            )
          ) : net.readyWith ? (
            <span className="font-bold text-toxic">✓ You’re ready – waiting for the host to start {mode.name}</span>
          ) : (
            <span className="text-gray-400">
              Playing <b style={{ color: mode.accent }}>{mode.name}</b> as P2. Pick how you play below and get ready.
            </span>
          )}
        </div>
        <button className="btn btn-ghost" onClick={net.leave}>
          Leave
        </button>
      </div>
    );
  }

  return (
    <div className="panel mx-auto grid w-full max-w-4xl grid-cols-1 gap-4 p-5 md:grid-cols-2">
      <div className="flex flex-col gap-2">
        <h3 className="text-lg font-extrabold text-white">Host a game</h3>
        <p className="text-sm text-gray-400">
          You’ll get a code to share. You run the game ({mode.emoji} {mode.name}), so the player with the faster computer should host.
        </p>
        <button className="btn btn-primary mt-auto" onClick={net.host} disabled={busy}>
          {busy && net.role === 'host' ? 'Creating…' : '🌐 Host online game'}
        </button>
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.trim().length === 5) net.join(code);
        }}
      >
        <h3 className="text-lg font-extrabold text-white">Join a friend</h3>
        <input
          className="rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-center font-mono text-2xl uppercase tracking-[0.3em] text-white outline-none focus:border-toxic"
          placeholder="CODE"
          maxLength={5}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          aria-label="Game code"
        />
        <button className="btn btn-ghost" type="submit" disabled={busy || code.length !== 5}>
          {busy && net.role === 'guest' ? 'Joining…' : 'Join game'}
        </button>
      </form>
      {(net.status === 'error' || net.status === 'closed') && net.error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200 md:col-span-2">{net.error}</div>
      )}
    </div>
  );
}

/**
 * What the setup screen's start buttons do: start right away (local), or online
 * the host starts once the guest is ready and the guest toggles "ready".
 */
export function useStartGame(): {
  begin: (control: ControlMode) => void;
  disabled: (control: ControlMode) => boolean;
  label: (control: ControlMode, local: string) => string;
} {
  const online = useGameStore((s) => s.online);
  const startGame = useGameStore((s) => s.startGame);
  const { status, role, peerReady, readyWith, setReady } = useNet();
  const paired = status === 'paired';

  return {
    begin: (control) => {
      if (!online) startGame(control);
      else if (paired && role === 'host' && peerReady) startGame(control);
      else if (paired && role === 'guest') setReady(readyWith === control ? null : control);
    },
    disabled: () => online && (!paired || (role === 'host' && !peerReady)),
    label: (control, local) => {
      if (!online) return local;
      if (!paired) return 'Connect to a teammate first';
      if (role === 'host') return peerReady ? `${local} (online)` : 'Waiting for teammate…';
      if (readyWith === control) return '✓ Ready – waiting for host (click to cancel)';
      return `I’m ready – playing with ${control === 'gesture' ? 'my hands' : 'mouse & keyboard'}`;
    },
  };
}
