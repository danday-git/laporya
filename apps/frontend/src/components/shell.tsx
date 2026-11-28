import { DemoBanner } from './demo-banner';
import { tr, useLanguage } from '../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Ticket,
  Files,
  Activity,
  BarChart3,
  Tags,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  AlarmClock,
  ListTodo,
  Building2,
  Search,
  MessageSquare,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '../lib/session';
import api, { getErrorMessage, setCsrfToken } from '../lib/api';
import { Avatar, ErrorState, Loading, notify, useConfirm } from './ui';
import { roles, type Role } from '../lib/types';
import { TicketPreview } from './ticket-preview';
import { NotificationButton } from './notifications';
import { ReminderButton } from './reminder-button';
import { read, write } from '../lib/service';

export function RoleRoute({ allowed, children }: { allowed: Role[]; children: React.ReactNode }) {
  useLanguage();
  const { session } = useSession();
  return session && allowed.includes(session.user.role) ? (
    children
  ) : (
    <Navigate to="/my-tickets" replace />
  );
}
export function Shell() {
  useLanguage();
  const confirm = useConfirm();
  const { session, loading, error, retry } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [drawer, setDrawer] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const taskReminders = useQuery({
    queryKey: ['tasks', 'reminders'],
    queryFn: () => write<{ data: { id: string; title: string }[]; dueCount: number }>('/tasks/reminders/check', {}),
    enabled: Boolean(session),
    refetchInterval: 30_000,
  });
  const chatUnread = useQuery({
    queryKey: ['chat', 'unread', session?.user.id],
    queryFn: ({ signal }) => read<{ count: number }>('/chat/unread', signal),
    enabled: Boolean(session),
    refetchInterval: 15_000,
  });
  useEffect(() => {
    taskReminders.data?.data.forEach((task) => notify(tr('Task segera dimulai: {0}', task.title)));
  }, [taskReminders.dataUpdatedAt]);
  useEffect(() => {
    setDrawer(false);
  }, [location.pathname]);
  useEffect(() => {
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [location.pathname, session?.user.id]);
  useEffect(() => {
    if (drawer && !dialog.current?.open) dialog.current?.showModal();
    if (!drawer && dialog.current?.open) dialog.current?.close();
  }, [drawer]);
  if (loading) return <Loading label={tr("Memeriksa sesi…")} />;
  if (error) return <ErrorState error={tr(error)} retry={retry} />;
  if (!session)
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  const support = session.user.role !== 'EMPLOYEE';
  const admin = session.user.role === 'ADMIN';
  const ticketLinks = [
    ...(support ? [{ to: '/dashboard', label: tr("Ringkasan"), icon: LayoutDashboard }] : []),
    { to: '/my-tickets', label: tr("Tiket Saya"), icon: Ticket },
    ...(support ? [{ to: '/tickets', label: tr("Semua Tiket"), icon: Files }] : []),
    { to: '/chat', label: tr('Chat'), icon: MessageSquare },
  ];
  const personalLinks = [
    { to: '/tasks', label: tr("Tasks"), icon: ListTodo },
    { to: '/reminders', label: tr("Pengingat"), icon: AlarmClock },
  ];
  const managementLinks = [
    { to: '/activity', label: tr("Aktivitas"), icon: Activity },
    { to: '/reports', label: tr("Laporan"), icon: BarChart3 },
    ...(admin ? [
      { to: '/admin/categories', label: tr("Kategori"), icon: Tags },
      { to: '/admin/groups', label: tr("Grup Divisi"), icon: Users },
    ] : []),
    { to: admin ? '/admin/users' : '/team', label: admin ? tr("Pengguna") : tr("Tim Support"), icon: Users },
  ];
  const logout = async () => {
    if (
      !(await confirm(tr("Keluar dari Lapor YA!? Anda dapat masuk kembali dengan akun yang sama."), {
        title: tr("Keluar dari aplikasi?"),
        confirmLabel: tr("Keluar"),
      }))
    )
      return;
    setLoggingOut(true);
    try {
      await api.post('/auth/logout');
      try {
        for (const key of Object.keys(sessionStorage))
          if (key.startsWith('lapor-draft')) sessionStorage.removeItem(key);
      } catch { /* Logout must still finish when browser storage is blocked. */ }
      setCsrfToken('');
      await client.cancelQueries();
      client.setQueryData(['session'], null);
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'session' });
      navigate('/login', { replace: true });
      window.dispatchEvent(new Event('lapor-session-expired'));
    } catch (e) {
      notify(getErrorMessage(e), true);
    } finally {
      setLoggingOut(false);
    }
  };
  const renderLinks = (links: typeof personalLinks) => links.map((link) => (
    <NavLink key={link.to} end to={link.to} className="nav-item" onClick={() => setDrawer(false)}>
      <link.icon size={17} aria-hidden="true" />
      {link.label}
      {link.to === '/tasks' && !!taskReminders.data?.dueCount && (
        <span className="nav-count" aria-label={tr('{0} task perlu diingat', taskReminders.data.dueCount)}>
          {taskReminders.data.dueCount}
        </span>
      )}
      {link.to === '/chat' && !!chatUnread.data?.count && (
        <span className="nav-count nav-count-chat" aria-label={tr('{0} chat belum dibaca', chatUnread.data.count)}>
          {chatUnread.data.count}
        </span>
      )}
    </NavLink>
  ));
  const sidebar = (
    <>
      <NavLink className="brand" to={support ? '/dashboard' : '/my-tickets'}>
        <img src="/brand/logo.svg" alt="Lapor YA!" width={180} height={48} />
      </NavLink>
      <nav aria-label={tr("Navigasi utama")}>
        <p className="nav-label">{tr("Helpdesk")}</p>
        {renderLinks(ticketLinks)}
        <p className="nav-label">{tr("Pribadi")}</p>
        {renderLinks(personalLinks)}
        {support && (
          <>
            <p className="nav-label">{tr("Manajemen")}</p>
            {renderLinks(managementLinks)}
          </>
        )}
      </nav>
      <div className="sidebar-bottom">
        <NavLink to="/settings" className="nav-item">
          <Settings size={17} aria-hidden="true" />
          {tr("Pengaturan")}</NavLink>
        <button
          className="nav-item"
          onClick={() => {
            void logout();
          }}
          disabled={loggingOut}
        >
          <LogOut size={17} aria-hidden="true" />
          {loggingOut ? tr("Keluar…") : tr("Keluar")}
        </button>
        <div className="profile">
          <Avatar name={session.user.name} />
          <div>
            <strong>{session.user.name}</strong>
            <span>{tr(roles[session.user.role])}</span>
          </div>
        </div>
      </div>
    </>
  );
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        {tr("Lewati navigasi")}</a>
      <aside className="sidebar">{sidebar}</aside>
      <header className="mobile-header">
        <button className="icon-button" aria-label={tr("Buka navigasi")} aria-expanded={drawer} aria-controls="mobile-navigation" onClick={() => setDrawer(true)}>
          <Menu size={22} aria-hidden="true" />
        </button>
        <img src="/brand/logo.svg" alt="Lapor YA!" width={180} height={48} />
        <ReminderButton />
        <NotificationButton />
      </header>
      <dialog
        ref={dialog}
        id="mobile-navigation"
        className="mobile-drawer"
        aria-label={tr("Navigasi")}
        onCancel={(e) => {
          e.preventDefault();
          setDrawer(false);
        }}
        onClick={(e) => {
          if (e.target === dialog.current) setDrawer(false);
        }}
      >
        <button
          className="drawer-close icon-button"
          aria-label={tr("Tutup navigasi")}
          onClick={() => setDrawer(false)}
        >
          <X size={20} aria-hidden="true" />
        </button>
        {sidebar}
      </dialog>
      <main id="main" className="main-content" tabIndex={-1}>
        <DemoBanner session={session} onLeave={() => { void logout(); }} />
        <div className="workspace-toolbar">
          <div className="workspace-context">
            <span className="workspace-mark"><Building2 size={16} aria-hidden="true" /></span>
            <span>{session.workspace}</span>
            {session.demo && <span className="demo-label">{tr("Demo · Data contoh")}</span>}
          </div>
          <div className="workspace-tools">
            <form className="workspace-search" role="search" aria-label={tr('Pencarian workspace')}
              key={location.pathname + (new URLSearchParams(location.search).get('search') ?? '')}
              onSubmit={(event) => {
                event.preventDefault();
                const term = String(new FormData(event.currentTarget).get('search') ?? '').trim();
                const path = support ? '/tickets' : '/my-tickets';
                navigate(term ? `${path}?${new URLSearchParams({ search: term })}` : path);
              }}>
              <input type="search" name="search" aria-label={tr('Cari tiket di workspace')}
                placeholder={tr('Cari tiket…')} autoComplete="off" maxLength={200} enterKeyHint="search"
                defaultValue={new URLSearchParams(location.search).get('search') ?? ''} />
              <button type="submit" aria-label={tr('Jalankan pencarian tiket')}>
                <Search size={16} aria-hidden="true" />
              </button>
            </form>
            <div className="workspace-actions">
              <ReminderButton />
              <NotificationButton />
            </div>
          </div>
        </div>
        <div className="workspace-content"><Outlet /></div>
      </main>
      {['/tickets', '/my-tickets', '/dashboard', '/activity'].includes(location.pathname) && (
        <TicketPreview />
      )}
    </div>
  );
}
