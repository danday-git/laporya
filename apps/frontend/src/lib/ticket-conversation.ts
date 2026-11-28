import { useInfiniteQuery } from '@tanstack/react-query';
import { read } from './service';
import type { Comment } from './types';

export function useTicketConversation(ticketId: string, enabled: boolean, live = false) {
  return useInfiniteQuery({
    queryKey: ['tickets', ticketId, 'comments'],
    initialPageParam: null as string | null,
    queryFn: ({ signal, pageParam }) =>
      read<Comment[]>(`/tickets/${ticketId}/comments${pageParam ? `?cursor=${pageParam}` : ''}`, signal),
    getNextPageParam: (last) => last.length === 50 ? last[0].id : undefined,
    enabled,
    refetchInterval: live ? 7000 : false,
  });
}
