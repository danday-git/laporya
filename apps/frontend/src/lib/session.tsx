import { createContext, useContext, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api, { setCsrfToken } from './api';
import type { Session } from './types';
import { Loading } from '../components/ui';
import { tr } from './i18n';
import { setUploadsDisabled } from '../components/comment-media';
const Context = createContext<{
  session: Session | null;
  loading: boolean;
  error: unknown;
  retry: () => void;
}>({ session: null, loading: true, error: null, retry: () => {} });
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const query = useQuery({
    queryKey: ['session'],
    queryFn: async ({ signal }) => {
      try {
        const { data } = await api.get<{ data: Session }>('/auth/me', { signal });
        signal.throwIfAborted();
        const previous = client.getQueryData<Session | null>(['session']);
        if (previous && previous.user.id !== data.data.user.id) {
          // Unmount private forms before reloading to drop old drafts in memory and pending callbacks.
          setCsrfToken('');
          setSwitchingAccount(true);
          return null;
        }
        setCsrfToken(data.data.csrfToken);
        return data.data;
      } catch (error) {
        if ((error as { response?: { status?: number } }).response?.status === 401) {
          setCsrfToken('');
          return null;
        }
        throw error;
      }
    },
    retry: false,
    staleTime: 30000,
    refetchOnWindowFocus: 'always',
  });
  useEffect(() => {
    setUploadsDisabled(query.data?.publicDemo === true);
  }, [query.data?.publicDemo]);
  useEffect(() => {
    if (switchingAccount) window.location.reload();
  }, [switchingAccount]);
  useEffect(() => {
    const expire = () => {
      setCsrfToken('');
      client.setQueryData(['session'], null);
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
    };
    window.addEventListener('lapor-session-expired', expire);
    return () => window.removeEventListener('lapor-session-expired', expire);
  }, [client]);
  if (switchingAccount) return <Loading label={tr('Memeriksa sesi…')} />;
  return (
    <Context.Provider
      value={{
        session: query.data ?? null,
        loading: query.isPending,
        error: query.error,
        retry: () => {
          void query.refetch();
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export const useSession = () => useContext(Context);
