import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { tr } from '../lib/i18n';
import type { Session } from '../lib/types';

function format(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Shown only on the public demo: what it is, how long the session lasts, how to leave. */
export function DemoBanner({ session, onLeave }: { session: Session; onLeave: () => void }) {
  const expires = session.demoExpiresAt ? new Date(session.demoExpiresAt).getTime() : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (expires === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [expires]);
  if (!session.publicDemo) return null;
  const remaining = expires === null ? null : expires - now;
  return (
    <div className="demo-banner" role="region" aria-label={tr('Informasi demo')}>
      <p>
        <strong>{tr('Demo publik.')}</strong>{' '}
        {tr('Data fiktif, dipakai bersama pengunjung lain, dan direset berkala. Jangan isi data pribadi.')}
      </p>
      <div className="demo-banner-actions">
        {remaining !== null && (
          <span className="demo-timer" role="timer" aria-label={tr('Sisa waktu sesi demo')}>
            <Timer size={14} aria-hidden="true" />
            {remaining > 0 ? format(remaining) : tr('Sesi berakhir')}
          </span>
        )}
        <button type="button" className="button secondary small" onClick={onLeave}>{tr('Akhiri demo')}</button>
      </div>
    </div>
  );
}
