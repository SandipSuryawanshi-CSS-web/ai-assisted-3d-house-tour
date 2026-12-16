import { useEffect, useRef, useState } from 'react';
import { backend } from '../services';
import { useSession } from '../stores/sessionStore';
import { navigate } from '../hooks/useHashRoute';

export function AccountMenu() {
  const { profile, setProfile } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, []);
  if (!profile) return null;
  const initials = (profile.fullName || profile.email).split(/[\s@.]/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('');
  return (
    <div className="relative" ref={ref}>
      <button className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-800 text-xs font-semibold text-white" onClick={() => setOpen(!open)}
        aria-label="Account" aria-expanded={open}>
        {initials}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-60 rounded-lg bg-white p-2 text-sm shadow-xl ring-1 ring-stone-200">
          <p className="px-2 font-medium">{profile.fullName || profile.email}</p>
          <p className="px-2 text-xs text-stone-500">{profile.email} · {profile.role}</p>
          {backend.mode === 'local' && <p className="mt-1 px-2 text-[11px] text-amber-700">Local demo mode - data stays in this browser.</p>}
          <hr className="my-2 border-stone-200" />
          <button className="w-full rounded px-2 py-1.5 text-left hover:bg-stone-100" onClick={() => { setOpen(false); navigate('#/'); }}>All projects</button>
          <button className="w-full rounded px-2 py-1.5 text-left hover:bg-stone-100" onClick={async () => { await backend.signOut(); setProfile(null); navigate('#/'); }}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
