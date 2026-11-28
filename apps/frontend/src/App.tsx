import { tr, useLanguage } from './lib/i18n';
import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SessionProvider, useSession } from './lib/session';
import { RoleRoute, Shell } from './components/shell';
import { ConfirmationProvider, Empty, Loading, Toasts } from './components/ui';
const LoginPage = lazy(() => import('./pages/login').then((module) => ({ default: module.LoginPage })));
const DashboardPage = lazy(() => import('./pages/dashboard').then((module) => ({ default: module.DashboardPage })));
const TicketsPage = lazy(() => import('./pages/tickets').then((module) => ({ default: module.TicketsPage })));
const NewTicketPage = lazy(() => import('./pages/new-ticket').then((module) => ({ default: module.NewTicketPage })));
const TicketDetailPage = lazy(() => import('./pages/detail').then((module) => ({ default: module.TicketDetailPage })));
const CategoriesPage = lazy(() => import('./pages/admin').then((module) => ({ default: module.CategoriesPage })));
const GroupsPage = lazy(() => import('./pages/admin').then((module) => ({ default: module.GroupsPage })));
const TeamPage = lazy(() => import('./pages/admin').then((module) => ({ default: module.TeamPage })));
const UsersPage = lazy(() => import('./pages/users').then((module) => ({ default: module.UsersPage })));
const ActivityPage = lazy(() => import('./pages/supporting').then((module) => ({ default: module.ActivityPage })));
const SettingsPage = lazy(() => import('./pages/supporting').then((module) => ({ default: module.SettingsPage })));
const RemindersPage = lazy(() => import('./pages/reminders').then((module) => ({ default: module.RemindersPage })));
const ReportsPage = lazy(() => import('./pages/reports').then((module) => ({ default: module.ReportsPage })));
const TasksPage = lazy(() => import('./pages/tasks').then((module) => ({ default: module.TasksPage })));
const WorkspaceChatPage = lazy(() => import('./pages/chat').then((module) => ({ default: module.WorkspaceChatPage })));
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000,
      retry: (count, error) =>
        ![401, 403, 404, 422].includes(
          (error as { response?: { status?: number } }).response?.status ?? 0,
        ) && count < 1,
      refetchOnWindowFocus: true,
    },
    mutations: { retry: false },
  },
});
function Home() {
  useLanguage();
  const { session } = useSession();
  return <Navigate to={session?.user.role === 'EMPLOYEE' ? '/my-tickets' : '/dashboard'} replace />;
}
const support = ['ADMIN', 'IT_SUPPORT'] as const;
const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    path: '/',
    element: <Shell />,
    children: [
      { index: true, element: <Home /> },
      {
        path: 'dashboard',
        element: (
          <RoleRoute allowed={[...support]}>
            <DashboardPage />
          </RoleRoute>
        ),
      },
      {
        path: 'tickets',
        element: (
          <RoleRoute allowed={[...support]}>
            <TicketsPage />
          </RoleRoute>
        ),
      },
      { path: 'my-tickets', element: <TicketsPage own /> },
      { path: 'reminders', element: <RemindersPage /> },
      { path: 'tasks', element: <TasksPage /> },
      { path: 'chat', element: <WorkspaceChatPage /> },
      { path: 'tickets/new', element: <NewTicketPage /> },
      { path: 'tickets/:id', element: <TicketDetailPage /> },
      {
        path: 'admin/users',
        element: (
          <RoleRoute allowed={['ADMIN']}>
            <UsersPage />
          </RoleRoute>
        ),
      },
      {
        path: 'admin/categories',
        element: (
          <RoleRoute allowed={['ADMIN']}>
            <CategoriesPage />
          </RoleRoute>
        ),
      },
      {
        path: 'admin/groups',
        element: (
          <RoleRoute allowed={['ADMIN']}>
            <GroupsPage />
          </RoleRoute>
        ),
      },
      {
        path: 'team',
        element: (
          <RoleRoute allowed={[...support]}>
            <TeamPage />
          </RoleRoute>
        ),
      },
      {
        path: 'activity',
        element: (
          <RoleRoute allowed={[...support]}>
            <ActivityPage />
          </RoleRoute>
        ),
      },
      {
        path: 'reports',
        element: (
          <RoleRoute allowed={[...support]}>
            <ReportsPage />
          </RoleRoute>
        ),
      },
      { path: 'settings', element: <SettingsPage /> },
      {
        path: '*',
        element: (
          <Empty
            title={tr("Halaman tidak ditemukan")}
            description={tr("Gunakan menu navigasi untuk kembali ke workspace.")}
          />
        ),
      },
    ],
  },
]);
export default function App() {
  useLanguage();
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <ConfirmationProvider>
          <Suspense fallback={<Loading label={tr("Memuat halaman…")} />}><RouterProvider router={router} /></Suspense>
        </ConfirmationProvider>
        <Toasts />
      </SessionProvider>
    </QueryClientProvider>
  );
}
