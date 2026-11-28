import { useEffect, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Mail } from 'lucide-react';
import { z } from 'zod';
import { tr } from '../lib/i18n';
import { getErrorMessage } from '../lib/api';
import { write } from '../lib/service';
import { AuthInput, AuthPasswordInput } from './auth-input';
import { Field, Spinner, ValidationSummary } from './ui';

const emailSchema = z.object({ email: z.string().trim().email('Masukkan email yang valid.') });
const resetSchema = z.object({
  password: z.string().min(8, 'Kata sandi harus 8–128 karakter.').max(128, 'Kata sandi harus 8–128 karakter.'),
  confirmation: z.string(),
}).refine(({ password, confirmation }) => password === confirmation, {
  path: ['confirmation'], message: 'Konfirmasi kata sandi belum cocok.',
});

function ResetRequest({ email, available }: { email: string; available?: boolean }) {
  const { register, handleSubmit, formState: { errors, submitCount } } =
    useForm<z.infer<typeof emailSchema>>({ resolver: zodResolver(emailSchema), defaultValues: { email }, shouldFocusError: false });
  const send = useMutation({
    mutationFn: (data: z.infer<typeof emailSchema>) => write<unknown>('/auth/forgot-password', data),
  });

  if (available === undefined) return <p role="status">{tr('Memeriksa cara pemulihan…')}</p>;
  if (!available) return <p>{tr('Pengiriman tautan reset belum tersedia. Hubungi admin tempat kerja.')}</p>;
  if (send.isSuccess) return (
    <p className="login-registration-status" role="status">
      {tr('Jika akun dapat dipulihkan, tautan reset akan dikirim. Periksa kotak masuk dan folder spam.')}
    </p>
  );

  return (
    <form onSubmit={handleSubmit((data) => send.mutate(data))} noValidate>
      <p>{tr('Masukkan email akunmu untuk menerima tautan reset.')}</p>
      <ValidationSummary attempt={submitCount} issues={[{ id: 'recovery-email', label: 'Email', message: errors.email?.message }]} />
      <Field id="recovery-email" label="Email" error={errors.email?.message}>
        <AuthInput id="recovery-email" icon={Mail} type="email" required autoComplete="username"
          spellCheck={false} autoCapitalize="none"
          aria-invalid={!!errors.email} aria-describedby={errors.email ? 'recovery-email-error' : undefined}
          {...register('email')} />
      </Field>
      {send.isError && <div className="inline-error" role="alert">{getErrorMessage(send.error)}</div>}
      <button type="submit" className="button primary full" disabled={send.isPending}>
        {send.isPending ? <><Spinner />{tr('Mengirim…')}</> : tr('Kirim tautan reset')}
      </button>
    </form>
  );
}

function ResetForm({ token, onReset }: { token: string; onReset: () => void }) {
  const { register, handleSubmit, reset, formState: { errors, submitCount } } =
    useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema), shouldFocusError: false });
  const update = useMutation({
    mutationFn: ({ password }: z.infer<typeof resetSchema>) => write<unknown>('/auth/reset-password', { token, password }),
    onSuccess: () => {
      reset();
      onReset();
    },
  });

  if (update.isSuccess) return (
    <p className="login-registration-status" role="status">
      {tr('Kata sandi berhasil diperbarui. Silakan masuk kembali.')}
    </p>
  );

  return (
    <form onSubmit={handleSubmit((data) => update.mutate(data))} noValidate>
      <ValidationSummary attempt={submitCount} issues={[
        { id: 'reset-password', label: tr('Kata sandi baru'), message: errors.password?.message },
        { id: 'reset-confirmation', label: tr('Konfirmasi kata sandi'), message: errors.confirmation?.message },
      ]} />
      <Field id="reset-password" label="Kata sandi baru" error={errors.password?.message} hint="Minimal 8 karakter.">
        <AuthPasswordInput id="reset-password" required autoComplete="new-password" aria-invalid={!!errors.password}
          aria-describedby={errors.password ? 'reset-password-error' : 'reset-password-hint'} {...register('password')} />
      </Field>
      <Field id="reset-confirmation" label="Konfirmasi kata sandi" error={errors.confirmation?.message}>
        <AuthPasswordInput id="reset-confirmation" confirmation required autoComplete="new-password" aria-invalid={!!errors.confirmation}
          aria-describedby={errors.confirmation ? 'reset-confirmation-error' : undefined} {...register('confirmation')} />
      </Field>
      {update.isError && <div className="inline-error" role="alert">{getErrorMessage(update.error)}</div>}
      <button type="submit" className="button primary full" disabled={update.isPending}>
        {update.isPending ? <><Spinner />{tr('Menyimpan…')}</> : tr('Simpan kata sandi baru')}
      </button>
    </form>
  );
}

export function PasswordRecovery({ token, email, available, onReset, onBack }: {
  token: string | null;
  email: string;
  available?: boolean;
  onReset: () => void;
  onBack: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const invalid = token !== null && !/^[a-zA-Z0-9_-]{43}$/.test(token);
  return (
    <>
      <h1 ref={heading} tabIndex={-1}>{tr(token === null ? 'Lupa kata sandi?' : 'Buat kata sandi baru')}</h1>
      {invalid ? (
        <p role="alert">{tr('Tautan reset tidak valid, sudah dipakai, atau kedaluwarsa. Minta tautan baru.')}</p>
      ) : token === null ? (
        <ResetRequest email={email} available={available} />
      ) : (
        <ResetForm token={token} onReset={onReset} />
      )}
      <button type="button" className="button secondary full login-recovery-back" onClick={onBack}>
        {tr('Kembali ke halaman masuk')}
      </button>
    </>
  );
}
