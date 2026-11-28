import api from './api';
import type { QueryClient } from '@tanstack/react-query';
export const read = async <T>(path: string, signal?: AbortSignal): Promise<T> =>
  (await api.get<{ data: T }>(path, { signal })).data.data;
export const write = async <T>(
  path: string,
  body: unknown,
  method: 'post' | 'patch' = 'post',
): Promise<T> => (await api[method]<{ data: T }>(path, body)).data.data;
export const refreshData = (client: QueryClient) =>
  Promise.all(
    [
      'tickets',
      'dashboard',
      'reports',
      'activities',
      'team',
      'users',
      'categories',
      'groups',
      'directory',
      'notifications',
      'reminders',
      'ticket-links',
      'ticket-participants',
      'tasks',
    ].map((key) => client.invalidateQueries({ queryKey: [key] })),
  );
