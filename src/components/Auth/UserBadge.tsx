import { useAuth } from '../../stores/authStore';

/** Top-right account chip on the main menu. */
export function UserBadge() {
  const user = useAuth((s) => s.user);
  const status = useAuth((s) => s.status);
  const openModal = useAuth((s) => s.openModal);
  const logout = useAuth((s) => s.logout);

  if (status === 'loading') return null;
  if (status === 'offline') {
    return <span className="rounded-full bg-black/50 px-3 py-1.5 text-xs text-gray-400">Offline – scores saved on this device only</span>;
  }
  if (!user) {
    return (
      <div className="flex gap-2">
        <button className="btn btn-ghost px-4 py-2 text-sm" onClick={() => openModal('login')}>
          Sign in
        </button>
        <button className="btn btn-primary px-4 py-2 text-sm" onClick={() => openModal('register')}>
          Sign up
        </button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/50 py-1 pl-4 pr-1 backdrop-blur">
      <span className="text-sm font-bold">
        🧟 <span className="text-toxic">{user.username}</span>
      </span>
      <button className="btn btn-ghost rounded-full px-3 py-1 text-xs" onClick={() => void logout()}>
        Sign out
      </button>
    </div>
  );
}
