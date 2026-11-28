import type { QueryClient } from '@tanstack/react-query';

type ChatAuthor = { id: string; name: string };
export type ChatMessage = {
  id: string; body: string; sequence: number; createdAt: string;
  editedAt: string | null; deletedAt: string | null; author: ChatAuthor;
};
export type ChatThread = {
  id: string; title: string | null; members: (ChatAuthor & { isActive: boolean })[];
  latestMessage: ChatMessage | null; updatedAt: string; unread: boolean;
  ownerId: string | null; archivedAt: string | null; deletedAt: string | null;
  restoreUntil: string | null; joinedAfterSequence: number;
};
export type ChatGroupInfo = { announcement: string; pinnedMessage: ChatMessage | null };
export type ChatEvent = {
  id: string; creatorId: string; title: string; description: string; startsAt: string; endsAt: string;
  reminderMinutes: number; notifyAll: boolean; recipientIds: string[];
};

export const jakartaDateTime = (value: string | Date) =>
  new Date(new Date(value).getTime() + 7 * 3_600_000).toISOString().slice(0, 16);

export function refreshChat(client: QueryClient, viewer: string, threadId?: string) {
  return Promise.all([
    client.invalidateQueries({ queryKey: ['chat', 'threads', viewer] }),
    client.invalidateQueries({ queryKey: ['chat', 'unread', viewer] }),
    ...(threadId ? [client.invalidateQueries({ queryKey: ['chat', 'messages', viewer, threadId] })] : []),
    ...(threadId ? [client.invalidateQueries({ queryKey: ['chat', 'group-info', viewer, threadId] })] : []),
  ]);
}
