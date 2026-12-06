import { useEffect, useState, type FormEvent } from 'react';
import { useAuth, type AuthTab } from '../../stores/authStore';
import { audio } from '../../utils/audio';
import { Modal } from '../common/Modal';

const COPY: Record<AuthTab, { title: string; submit: string; busy: string }> = {
  login: { title: 'Sign in', submit: 'Sign in', busy: 'Signing in…' },
  register: { title: 'Create account', submit: 'Create account', busy: 'Creating…' },
};

export function AuthModal() {
  const tab = useAuth((s) => s.modal);
  const openModal = useAuth((s) => s.openModal);
  const closeModal = useAuth((s) => s.closeModal);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Fresh form each time the modal opens or switches tab (keep the username).
  useEffect(() => {
    setPassword('');
    setConfirm('');
    setError(null);
  }, [tab]);

  const current = tab ?? 'login';
  const copy = COPY[current];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (current === 'register' && password !== confirm) {
      setError('Passwords don’t match.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const auth = useAuth.getState();
      await (current === 'login' ? auth.login(username.trim(), password) : auth.register(username.trim(), password));
      audio.play('click');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={tab !== null} onClose={closeModal} title={copy.title}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <p className="text-sm text-gray-400">
          {current === 'login'
            ? 'Sign in to post your scores to the global leaderboard.'
            : 'Pick a name for the leaderboard. You can still play without an account.'}
        </p>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Username
          <input
            className="field"
            autoFocus
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            minLength={3}
            maxLength={20}
            pattern="[A-Za-z0-9_]{3,20}"
            title="3–20 letters, numbers or underscores"
            required
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Password
          <input
            className="field"
            type="password"
            autoComplete={current === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={current === 'register' ? 8 : undefined}
            maxLength={128}
            required
          />
        </label>
        {current === 'register' && (
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Confirm password
            <input
              className="field"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              maxLength={128}
              required
            />
          </label>
        )}

        {error && (
          <div role="alert" className="rounded-lg border border-blood/40 bg-blood/10 px-3 py-2 text-sm text-red-200">
            {error}
          </div>
        )}

        <button type="submit" className="btn btn-primary py-3 text-lg disabled:opacity-60" disabled={busy}>
          {busy ? copy.busy : copy.submit}
        </button>
        <p className="text-center text-sm text-gray-400">
          {current === 'login' ? 'New here? ' : 'Already have an account? '}
          <button type="button" className="font-bold text-toxic hover:underline" onClick={() => openModal(current === 'login' ? 'register' : 'login')}>
            {current === 'login' ? 'Create an account' : 'Sign in'}
          </button>
        </p>
      </form>
    </Modal>
  );
}
