import { tr, useLanguage } from '../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Bell, Mail, MessageSquare, Ticket, UserRound } from 'lucide-react';
import { isAxiosError } from 'axios';
import { useSession } from '../lib/session';
import { read, write } from '../lib/service';
import { getErrorMessage, setCsrfToken, type ApiError } from '../lib/api';
import type { Session } from '../lib/types';
import { Field, Loading, Spinner } from '../components/ui';
import { AuthInput, AuthPasswordInput } from '../components/auth-input';
import { PasswordRecovery } from '../components/password-recovery';
import { DemoEntry } from '../components/demo-entry';

const passwordSchema = z.string().min(1, 'Kata sandi wajib diisi.').max(128, 'Kata sandi maksimal 128 karakter.');
const credentials = z.object({
  name: z.string().trim().optional(),
  email: z.string().trim().min(1, 'Email wajib diisi.').pipe(
    z.email('Format email belum sesuai. Periksa kembali email Anda.').max(254, 'Email terlalu panjang. Gunakan email maksimal 254 karakter.'),
  ),
  password: passwordSchema,
});
const registration = credentials.extend({
  name: z.string().trim().min(1, 'Nama lengkap wajib diisi.').min(2, 'Nama minimal 2 karakter.')
    .max(100, 'Nama maksimal 100 karakter. Gunakan nama yang lebih singkat.'),
  password: passwordSchema.min(8, 'Gunakan minimal 8 karakter untuk kata sandi.'),
});
type Credentials = z.infer<typeof credentials>;

function getLoginError(error: unknown) {
  if (isAxiosError<ApiError>(error)) {
    const status = error.response?.status;
    if (status === 401) {
      if (error.response?.data?.message === 'Sesi gagal dibuat. Silakan coba lagi.')
        return tr('Sesi gagal dibuat. Silakan coba lagi.');
      return tr('Email atau kata sandi belum cocok. Periksa kembali, lalu coba lagi.');
    }
    if (status === 403 && error.response?.data?.message === 'Asal permintaan tidak diizinkan.')
      return tr('Buka aplikasi dari tautan resmi tempat kerjamu, lalu coba masuk lagi.');
    if (status === 429) return tr('Terlalu banyak percobaan masuk. Tunggu 15 menit, lalu coba lagi.');
    if (status !== undefined && status >= 500)
      return tr('Layanan login sedang bermasalah. Coba lagi beberapa saat. Jika masih gagal, hubungi admin.');
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')
      return tr('Layanan login terlalu lama merespons. Periksa koneksi, lalu coba lagi.');
  }
  return getErrorMessage(error);
}

export function LoginPage() {
  const language = useLanguage();
  const { session, loading } = useSession();
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const startedFields = useRef(new Set<string>());
  const resetToken = new URLSearchParams(location.hash.slice(1)).get('reset');
  const recovery = resetToken !== null || new URLSearchParams(location.search).has('forgot');
  const isRegister = mode === 'register';
  useEffect(() => {
    document.title = tr(recovery ? 'Pemulihan akun | Lapor YA!' : isRegister ? 'Daftar | Lapor YA!' : 'Masuk | Lapor YA!');
  }, [isRegister, language, recovery]);

  const methods = useQuery({
    queryKey: ['auth-methods'],
    queryFn: ({ signal }) => read<{ google: boolean; passwordReset: boolean; demo?: boolean }>('/auth/methods', signal),
    enabled: !session,
  });
  const { register, handleSubmit, getValues, watch, reset, formState: { errors, isValid, touchedFields } } =
    useForm<Credentials>({
      mode: 'all',
      resolver: zodResolver(isRegister ? registration : credentials),
      defaultValues: { name: '', email: '', password: '' },
    });
  const values = watch();
  function enter(data: Session) {
    setCsrfToken(data.csrfToken);
    client.setQueryData(['session'], data);
    const from = (location.state as { from?: string } | null)?.from;
    navigate(
      from?.startsWith('/') && !from.startsWith('//')
        ? from
        : data.user.role === 'EMPLOYEE' ? '/my-tickets' : '/dashboard',
      { replace: true },
    );
  }
  const login = useMutation({
    mutationFn: ({ email, password }: Credentials) => write<Session>('/auth/login', { email, password }),
    onSuccess: enter,
  });
  const signUp = useMutation({
    mutationFn: (values: Credentials) => write<{ message: string }>('/auth/register', values),
    onSuccess: () => {
      startedFields.current.clear();
      reset({ name: '', email: getValues('email'), password: '' });
    },
  });
  const google = useMutation({
    mutationFn: async () => {
      const response = await write<{ url: string }>('/auth/google', {});
      const url = new URL(response.url);
      if (url.origin !== 'https://accounts.google.com') throw new Error('Invalid Google sign-in URL');
      window.location.assign(url);
    },
  });
  if (loading) return <Loading label={tr('Memeriksa sesi…')} />;
  if (session && resetToken === null) {
    return <Navigate to={session.user.role === 'EMPLOYEE' ? '/my-tickets' : '/dashboard'} replace />;
  }

  const action = isRegister ? signUp : login;
  const pending = action.isPending || google.isPending || google.isSuccess;
  const showGoogle = !isRegister && methods.data?.google === true;
  const googleStatus = new URLSearchParams(location.search).get('google');
  const emailFilled = Boolean(values.email.trim());
  const passwordFilled = Boolean(values.password);
  const firstCredentialEdit = (focusedField === 'email' && !touchedFields.email)
    || (focusedField === 'password' && !touchedFields.password);

  function fieldError(name: keyof Credentials) {
    if (firstCredentialEdit || !touchedFields[name] || focusedField === name) return undefined;
    // Wait for both credentials, except when the user clears a field they already filled.
    if (!emailFilled && !(name === 'email' && startedFields.current.has(name))) return undefined;
    if (!passwordFilled && !(name === 'password' && startedFields.current.has(name))) return undefined;
    if (name === 'name' && !values.name?.trim() && !startedFields.current.has(name)) return undefined;
    return errors[name]?.message;
  }

  const nameError = fieldError('name');
  const emailError = fieldError('email');
  const passwordError = fieldError('password');

  function changeMode(next: typeof mode) {
    if (next === mode) return;
    login.reset();
    signUp.reset();
    google.reset();
    startedFields.current.clear();
    reset({ name: '', email: getValues('email'), password: '' });
    setMode(next);
    if (googleStatus) navigate('/login', { replace: true, state: location.state });
  }

  return (
    <main className="login-layout">
      <aside className="login-context" aria-labelledby="login-context-title">
        <img className="login-context-brand" src="/brand/logo-white.svg" alt="Lapor YA!" width={200} height={54} />
        <div className="login-context-body">
          <p className="login-context-label">{tr('Helpdesk internal')}</p>
          <h2 id="login-context-title">{tr('Satu tempat untuk laporan dan tindak lanjut.')}</h2>
          <p className="login-context-description">{tr('Laporkan kendala kerja dan ikuti penanganannya sampai selesai.')}</p>
          <ul className="login-context-features">
            <li><Ticket size={17} aria-hidden="true" />{tr('Lacak status tiket')}</li>
            <li><MessageSquare size={17} aria-hidden="true" />{tr('Balas tim support di tiket')}</li>
            <li><Bell size={17} aria-hidden="true" />{tr('Atur pengingat pribadi')}</li>
          </ul>
        </div>
      </aside>
      <div className="login-card">
        <img className="login-brand" src="/brand/logo.svg" alt="Lapor YA!" width={200} height={54} />
        {recovery ? (
          <PasswordRecovery token={resetToken} email={getValues('email')}
            available={methods.isPending ? undefined : methods.data?.passwordReset === true}
            onBack={() => navigate('/login', { replace: true, state: location.state })}
            onReset={() => { void client.invalidateQueries({ queryKey: ['session'] }); }} />
        ) : methods.data?.demo ? (
          <DemoEntry onSession={enter} />
        ) : <>
        <h1>{tr(isRegister ? 'Daftar akun kerja' : 'Masuk ke akunmu')}</h1>
        <p>{tr(isRegister ? 'Akun baru dapat digunakan setelah diaktifkan oleh admin.' : 'Gunakan email dan kata sandi kantor.')}</p>
        <div className="login-modes" role="group" aria-label={tr('Pilihan akses akun')}>
          <button type="button" aria-pressed={!isRegister} disabled={pending} onClick={() => changeMode('login')}>
            {tr('Masuk ke akun')}
          </button>
          <button type="button" aria-pressed={isRegister} disabled={pending} onClick={() => changeMode('register')}>
            {tr('Buat akun')}
          </button>
        </div>
        {!isRegister && googleStatus && (
          <div className="inline-error" role="alert">
            {tr(googleStatus === 'approval'
              ? 'Akun Google ini menunggu aktivasi admin atau sedang nonaktif.'
              : googleStatus === 'use-password'
                ? 'Email ini sudah terdaftar. Silakan masuk dengan kata sandi akun Lapor YA!.'
                : 'Login Google belum berhasil. Coba kembali atau gunakan kata sandi.')}
          </div>
        )}
        <form className="credential-form" noValidate
          onSubmit={handleSubmit((data) => {
            if (pending) return;
            if (isRegister) signUp.mutate(data);
            else login.mutate(data);
          })}
          onFocus={({ target }) => {
            if (target instanceof HTMLInputElement) setFocusedField(target.name);
          }}
          onBlur={() => setFocusedField(null)}
          onChange={({ target }) => {
            if (target instanceof HTMLInputElement && (target.name === 'password' ? target.value : target.value.trim()))
              startedFields.current.add(target.name);
            if (action.isError) action.reset();
          }}>
          {isRegister && (
            <Field id="name" label={tr('Nama lengkap')} error={nameError} reserveFeedback>
              <AuthInput id="name" icon={UserRound} autoComplete="name" required aria-invalid={!!nameError}
                aria-describedby={nameError ? 'name-error' : undefined} {...register('name')} />
            </Field>
          )}
          <Field id="email" label="Email" error={emailError} reserveFeedback>
            <AuthInput id="email" icon={Mail} required type="email" spellCheck={false} autoCapitalize="none"
              autoComplete="username" aria-invalid={!!emailError} readOnly={!isRegister && login.isPending}
              aria-describedby={emailError ? 'email-error' : undefined} {...register('email')} />
          </Field>
          <div className={isRegister ? undefined : 'login-password-field'}>
            <Field id="password" label={tr('Kata sandi')} error={passwordError} reserveFeedback
              hint={isRegister ? 'Minimal 8 karakter.' : undefined}>
              <AuthPasswordInput id="password" key={mode} required
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                aria-invalid={!!passwordError} readOnly={!isRegister && login.isPending}
                aria-describedby={passwordError ? 'password-error' : isRegister ? 'password-hint' : undefined}
                {...register('password')} />
              {!isRegister && (
                <Link className="login-forgot" to="/login?forgot=1" state={location.state}>
                  {tr('Lupa kata sandi?')}
                </Link>
              )}
            </Field>
          </div>
          {isRegister && signUp.isError && (
            <div className="inline-error" role="alert">{getErrorMessage(signUp.error)}</div>
          )}
          {!isRegister && (
            <div role="status" aria-atomic="true">
              {login.isPending && <span className="sr-only">{tr('Memeriksa…')}</span>}
              {login.isError && (
                <p className="inline-error login-form-error">
                  <AlertCircle size={18} aria-hidden="true" />
                  <span>{getLoginError(login.error)}</span>
                </p>
              )}
            </div>
          )}
          {isRegister && signUp.isSuccess && (
            <p className="login-registration-status" role="status">
              {tr('Permintaan diterima. Jika ini akun baru, hubungi admin untuk verifikasi dan aktivasi.')}
            </p>
          )}
          <button type="submit" className="button primary full" disabled={pending || !isValid}>
            {tr(action.isPending ? 'Memeriksa…' : isRegister ? 'Kirim pendaftaran' : 'Masuk ke Aplikasi')}
            {action.isPending ? <Spinner /> : <ArrowRight size={17} aria-hidden="true" />}
          </button>
        </form>
        {showGoogle && (
          <>
            <div className="login-divider">{tr('atau')}</div>
            <button
              type="button"
              className="button secondary full"
              disabled={pending}
              onClick={() => google.mutate()}
            >
              <span className="login-google-mark" aria-hidden="true">G</span>
              {tr('Masuk dengan Google')}
              {(google.isPending || google.isSuccess) && <Spinner />}
            </button>
          </>
        )}
        {!isRegister && google.isError && (
          <div className="inline-error login-google-error" role="alert">{getErrorMessage(google.error)}</div>
        )}
        <div className="login-help">
          <strong>{tr('Butuh bantuan masuk?')}</strong>
          <p>{tr('Hubungi admin di tempat kerjamu jika belum punya akses.')}</p>
        </div>
        </>}
      </div>
    </main>
  );
}
