import { useMutation } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Headset, ShieldCheck, UserRound, type LucideIcon } from 'lucide-react';
import { tr } from '../lib/i18n';
import { write } from '../lib/service';
import { getErrorMessage, type ApiError } from '../lib/api';
import type { Session } from '../lib/types';
import { Spinner } from './ui';

type DemoRole = 'EMPLOYEE' | 'IT_SUPPORT' | 'ADMIN';
const roles: { role: DemoRole; icon: LucideIcon; title: string; text: string }[] = [
  { role: 'EMPLOYEE', icon: UserRound, title: 'Karyawan',
    text: 'Buat tiket, balas percakapan, dan pantau statusnya.' },
  { role: 'IT_SUPPORT', icon: Headset, title: 'IT Support',
    text: 'Kelola antrean, atur penugasan, lihat dashboard dan laporan SLA.' },
  { role: 'ADMIN', icon: ShieldCheck, title: 'Admin',
    text: 'Lihat pengguna, kategori, dan target SLA. Pengaturan hanya dapat dibaca.' },
];

function demoError(error: unknown) {
  if (isAxiosError<ApiError>(error)) {
    const status = error.response?.status;
    if (status === 429) return tr('Terlalu banyak percobaan. Coba lagi dalam satu jam.');
    if (status === 503) return tr(error.response?.data?.message ?? 'Demo sedang tidak tersedia. Coba lagi nanti.');
  }
  return getErrorMessage(error);
}

export function DemoEntry({ onSession }: { onSession: (session: Session) => void }) {
  const start = useMutation({
    mutationFn: (role: DemoRole) => write<Session>('/auth/demo', { role }),
    onSuccess: onSession,
  });
  return (
    <section className="demo-entry" aria-labelledby="demo-entry-title">
      <h1 id="demo-entry-title">{tr('Coba demo Lapor YA!')}</h1>
      <p>{tr('Pilih peran untuk mulai. Tanpa daftar, tanpa email, tanpa kata sandi.')}</p>
      <ul className="demo-roles">
        {roles.map(({ role, icon: Icon, title, text }) => (
          <li key={role}>
            <button type="button" className="demo-role" disabled={start.isPending}
              onClick={() => start.mutate(role)}>
              <span className="demo-role-icon"><Icon size={20} aria-hidden="true" /></span>
              <span className="demo-role-body">
                <strong>{tr(title)}</strong>
                <span>{tr(text)}</span>
              </span>
              {start.isPending && start.variables === role && <Spinner />}
            </button>
          </li>
        ))}
      </ul>
      {start.isError && <div className="inline-error" role="alert">{demoError(start.error)}</div>}
      <ul className="demo-rules" aria-label={tr('Yang perlu diketahui')}>
        <li>{tr('Semua data fiktif dan dipakai bersama pengunjung lain. Jangan isi data pribadi atau rahasia.')}</li>
        <li>{tr('Sesi berlangsung 30 menit. Seluruh data demo direset secara berkala.')}</li>
        <li>{tr('Unggah gambar dan pengelolaan akun dinonaktifkan agar demo tetap aman.')}</li>
      </ul>
    </section>
  );
}
