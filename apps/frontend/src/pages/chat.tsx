import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ChevronLeft, Hash, Pencil, Pin, PinOff, Plus, Search, Ticket as TicketIcon, Trash2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Avatar, Badge, Empty, ErrorState, Field, Loading, Modal, Spinner, notify, useConfirm, useUnsaved } from '../components/ui';
import { ChatThreadHeader, RestoreChatGroup } from '../components/chat-management';
import { ChatCalendar } from '../components/chat-calendar';
import { ChatGroupTools } from '../components/chat-group-info';
import { TicketConversation } from '../components/ticket-conversation';
import { AttachmentGallery } from '../components/comment-media';
import { useTicketRead } from '../components/ticket-followup';
import { useTicketConversation } from '../lib/ticket-conversation';
import api, { getErrorMessage } from '../lib/api';
import { refreshChat, type ChatGroupInfo, type ChatMessage, type ChatThread } from '../lib/chat';
import { tr, useLanguage } from '../lib/i18n';
import { read, write } from '../lib/service';
import { useSession } from '../lib/session';
import { date, type Directory, type Page, type Ticket } from '../lib/types';

type ChatPage = { data: ChatMessage[]; nextBefore: number | null };
type ChatFilter = 'all' | 'direct' | 'group' | 'ticket' | 'unread' | 'open' | 'archived' | 'deleted';

const threadPath = (id: string) => '/chat?' + new URLSearchParams({ thread: id });
const ticketPath = (id: string) => '/chat?' + new URLSearchParams({ ticket: id });
const threadName = (thread: ChatThread, viewer: string) =>
  thread.title ?? thread.members.find((member) => member.id !== viewer)?.name ?? tr('Percakapan pribadi');

export function WorkspaceChatPage() {
  const language = useLanguage();
  const { session } = useSession();
  const viewer = session!.user.id;
  const scope = session!.user.role === 'EMPLOYEE' ? 'mine' : 'all';
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [search, setSearch] = useState('');
  const [ticketSearch, setTicketSearch] = useState('');
  const [creating, setCreating] = useState<'direct' | 'group' | null>(null);
  const listRef = useRef<HTMLInputElement>(null);
  const selectedId = params.get('thread');
  const selectedTicketId = params.get('ticket');
  const activeId = selectedTicketId ?? selectedId;
  const previousId = useRef(activeId);
  useEffect(() => {
    if (previousId.current && !activeId) listRef.current?.focus({ preventScroll: true });
    previousId.current = activeId;
  }, [activeId]);
  useEffect(() => {
    const timer = window.setTimeout(() => setTicketSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  const threads = useQuery({
    queryKey: ['chat', 'threads', viewer],
    queryFn: ({ signal }) => read<ChatThread[]>('/chat', signal),
    refetchInterval: 7000,
  });
  const selected = threads.data?.find((thread) => thread.id === selectedId);
  const showTickets = filter === 'all' || filter === 'direct' || filter === 'ticket' || filter === 'unread' || filter === 'open';
  const ticketParams = new URLSearchParams({ scope, limit: '12' });
  if (ticketSearch) ticketParams.set('search', ticketSearch);
  if (filter === 'unread') ticketParams.set('read_state', 'unread');
  if (filter === 'open') ticketParams.set('status', 'OPEN');
  const tickets = useInfiniteQuery({
    queryKey: ['tickets', scope, 'chat', viewer, ticketParams.toString()],
    initialPageParam: 1,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams(ticketParams);
      params.set('page', String(pageParam));
      return (await api.get<Page<Ticket>>(`/tickets?${params}`, { signal })).data;
    },
    getNextPageParam: (page) => page.page < page.totalPages ? page.page + 1 : undefined,
    enabled: showTickets,
    refetchInterval: 30_000,
  });
  const ticketRows = tickets.data?.pages.flatMap((page) => page.data) ?? [];
  const needle = search.trim().toLocaleLowerCase();
  const filtered = threads.data?.filter((thread) => {
    if (Boolean(thread.deletedAt) !== (filter === 'deleted')) return false;
    if (!thread.deletedAt && Boolean(thread.archivedAt) !== (filter === 'archived')) return false;
    if (filter === 'direct' && thread.title) return false;
    if (filter === 'group' && !thread.title) return false;
    if (filter === 'unread' && !thread.unread) return false;
    return !needle || threadName(thread, viewer).toLocaleLowerCase().includes(needle)
      || thread.members.some((member) => member.id !== viewer && member.name.toLocaleLowerCase().includes(needle));
  }) ?? [];
  const filters = [
    ['all', 'Semua chat'], ['direct', 'Pribadi'], ['group', 'Grup'], ['unread', 'Belum dibaca'], ['open', 'Terbuka'],
  ] as const;
  const folder = filter === 'archived' || filter === 'deleted';
  const exitThread = (view: 'all' | 'archived' | 'deleted') => {
    setFilter(view);
    setSearch('');
    setParams({});
  };

  return (
    <div className="chat-page" data-thread-open={Boolean(activeId)}>
      <header className="chat-page-header">
        <h1>{tr('Thread Chat')}</h1>
        <p>{tr('Buka percakapan tiket, pesan pribadi, dan grup dari satu tempat.')}</p>
      </header>
      <div className="card chat-board" data-conversation={Boolean(activeId)}>
        <section className="chat-inbox" aria-label={tr('Daftar percakapan')}>
          <div className="chat-inbox-toolbar">
            <label className="search-field">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">{tr('Cari percakapan')}</span>
              <input ref={listRef} type="search" value={search} onChange={(event) => setSearch(event.target.value)}
                placeholder={tr('Cari percakapan…')} />
            </label>
            <div className="chat-filter-row">
              <div className="chat-filters" role="group" aria-label={tr('Filter percakapan')}>
                {filters.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value}
                  aria-label={value === 'all' ? tr(label) : undefined}
                  onClick={() => setFilter(value)}>{value === 'all' ? (language === 'en-US' ? 'All' : 'Semua') : tr(label)}</button>)}
              </div>
              <select className="chat-folder-select" aria-label={tr('Folder chat')} value={['ticket', 'archived', 'deleted'].includes(filter) ? filter : ''}
                onChange={(event) => setFilter((event.target.value || 'all') as ChatFilter)}>
                <option value="">{tr('Lainnya')}</option>
                <option value="ticket">{tr('Tiket')}</option>
                <option value="archived">{tr('Arsip')}</option>
                {(filter === 'deleted' || threads.data?.some(({ deletedAt }) => deletedAt)) && <option value="deleted">{tr('Grup dihapus')}</option>}
              </select>
            </div>
          </div>
          <div className="chat-thread-list">
            {filter !== 'ticket' && (threads.isPending ? <Loading label={tr('Memuat percakapan…')} /> : threads.isError && !threads.data ? (
              <ErrorState error={threads.error} retry={() => void threads.refetch()} />
            ) : (
              <>
                {threads.isError && <p className="inline-error" role="alert">{tr('Daftar percakapan belum diperbarui.')}</p>}
                {folder ? <section className="chat-list-section" aria-label={tr(filter === 'archived' ? 'Arsip' : 'Grup dihapus')}>
                  {filtered.length ? <ul>{filtered.map((thread) => (
                    <li key={thread.id}><ThreadLink to={threadPath(thread.id)} selected={thread.id === selectedId && !selectedTicketId}
                      name={threadName(thread, viewer)} subtitle={tr(thread.deletedAt ? 'Grup dihapus' : 'Diarsipkan')}
                      updatedAt={thread.updatedAt} unread={false} icon={thread.title ? <Hash size={17} aria-hidden="true" /> : undefined} /></li>
                  ))}</ul> : <p className="chat-list-empty">{tr('Tidak ada percakapan yang cocok')}</p>}
                </section> : (['group', 'direct'] as const).map((kind) => {
                  if (filter !== 'all' && filter !== 'unread' && filter !== 'open' && filter !== kind) return null;
                  const group = kind === 'group';
                  const items = filtered.filter((item) => Boolean(item.title) === group);
                  return <section key={kind} className="chat-list-section" aria-label={tr(group ? 'Grup chat' : 'Pesan pribadi')}>
                    <div className="chat-list-heading"><h2>{tr(group ? 'Grup chat' : 'Pesan pribadi')} ({items.length})</h2>
                      <button type="button" className="chat-list-add" onClick={() => setCreating(kind)}
                        aria-label={tr(group ? 'Grup chat baru' : 'Pesan pribadi baru')}><Plus size={13} aria-hidden="true" />{tr('Baru')}</button>
                    </div>
                    {items.length ? <ul>{items.map((thread) => {
                      const name = threadName(thread, viewer);
                      return <li key={thread.id}><ThreadLink to={threadPath(thread.id)} selected={thread.id === selectedId && !selectedTicketId}
                        name={name}
                        subtitle={group ? tr('{0} anggota', thread.members.length) : thread.latestMessage?.deletedAt ? tr('Pesan dihapus.') : thread.latestMessage?.body ?? tr('Belum ada pesan.')}
                        updatedAt={thread.updatedAt} unread={thread.unread} channel={group} /></li>;
                    })}</ul> : <p className="chat-list-empty">{tr('Tidak ada percakapan yang cocok')}</p>}
                  </section>;
                })}
              </>
            ))}
            {showTickets && <section className="chat-list-section" aria-label={tr('Percakapan tiket')}>
              <div className="chat-list-heading"><h2>{tr('Percakapan tiket')}</h2></div>
              {tickets.isPending ? <Loading label={tr('Memuat tiket…')} /> : tickets.isError && !ticketRows.length ? (
                <ErrorState error={tickets.error} retry={() => void tickets.refetch()} />
              ) : ticketRows.length ? <ul>{ticketRows.map((ticket) => (
                <li key={ticket.id}><ThreadLink to={ticketPath(ticket.id)} selected={ticket.id === selectedTicketId}
                  name={ticket.subject} subtitle={`${ticket.ticketNumber} · ${ticket.requester.name}`} updatedAt={ticket.updatedAt}
                  unread={ticket.isUnread === true} icon={<TicketIcon size={16} aria-hidden="true" />} /></li>
              ))}</ul> : <p className="chat-list-empty">{tr('Tidak ada tiket yang sesuai')}</p>}
              {tickets.hasNextPage && <button type="button" className="text-button chat-list-more" disabled={tickets.isFetchingNextPage}
                onClick={() => void tickets.fetchNextPage()}>{tr('Muat lebih banyak tiket')}</button>}
              {tickets.isError && !!ticketRows.length && <button type="button" className="text-button chat-list-more" onClick={() => void tickets.refetch()}>{tr('Coba Lagi')}</button>}
            </section>}
          </div>
        </section>
        <section className="chat-conversation" aria-label={tr('Percakapan terpilih')}>
          {selectedTicketId ? <TicketThreadPanel key={selectedTicketId} id={selectedTicketId} /> : selected ? (
            selected.deletedAt ? <>
              <Link className="chat-back text-button" to="/chat">{tr('Kembali ke daftar chat')}</Link>
              <RestoreChatGroup thread={selected} viewer={viewer} onRestore={() => setFilter('all')} />
            </> : <ThreadPanel key={selected.id + ':' + selected.joinedAfterSequence} thread={selected} viewer={viewer} onExit={exitThread} />
          ) : selectedId ? (
            <>
              <Link className="chat-back text-button" to="/chat">{tr('Kembali ke daftar chat')}</Link>
              {threads.isPending ? <Loading label={tr('Memuat percakapan…')} /> : threads.isError ?
                <ErrorState error={threads.error} retry={() => void threads.refetch()} /> :
                <Empty title={tr('Percakapan tidak tersedia.')} description={tr('Pilih percakapan lain dari daftar.')} />}
            </>
          ) : <Empty title={tr('Pilih percakapan')} description={tr('Pesan akan muncul di sini.')} />}
        </section>
      </div>
      {creating && <CreateDialog viewer={viewer} group={creating === 'group'} close={() => setCreating(null)} onCreated={(thread) => {
        setCreating(null);
        setFilter('all');
        setSearch('');
        setParams({ thread });
      }} />}
    </div>
  );
}

function ThreadLink({ to, selected, name, subtitle, updatedAt, unread, icon, channel = false }: {
  to: string; selected: boolean; name: string; subtitle: string; updatedAt: string; unread: boolean; icon?: React.ReactNode; channel?: boolean;
}) {
  return <Link to={to} aria-current={selected ? 'true' : undefined} className="chat-thread-link" data-channel={channel}>
    {channel ? <Hash className="chat-list-hash" size={15} aria-hidden="true" /> : icon ? <span className="avatar">{icon}</span> : <Avatar name={name} />}
    <span className="chat-thread-copy">
      <span className="chat-thread-line"><strong>{name}</strong>{!channel && <time dateTime={updatedAt} title={date(updatedAt, true)}>{date(updatedAt)}</time>}</span>
      <span className="chat-thread-line"><span>{subtitle}</span></span>
    </span>
    {unread && <span className="chat-unread"><span className="sr-only">{tr('Belum dibaca')}</span></span>}
  </Link>;
}

function CreateDialog({ viewer, group, close, onCreated }: {
  viewer: string; group: boolean; close: () => void; onCreated: (id: string) => void;
}) {
  const client = useQueryClient();
  const [title, setTitle] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const directory = useQuery({ queryKey: ['directory'], queryFn: ({ signal }) => read<Directory>('/directory', signal) });
  const create = useMutation({
    mutationFn: () => write<{ id: string }>('/chat', { recipient_ids: selected, ...(group ? { title: title.trim() } : {}) }),
    onSuccess: async ({ id }) => {
      await client.invalidateQueries({ queryKey: ['chat', 'threads', viewer] });
      onCreated(id);
    },
  });
  const people = directory.data?.users.filter((person) => person.id !== viewer) ?? [];
  const visible = people.filter(({ name, id }) => selected.includes(id) || name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const valid = group ? title.trim().length >= 2 && selected.length >= 2 : selected.length === 1;

  return (
    <Modal title={tr(group ? 'Grup chat baru' : 'Pesan pribadi baru')} onClose={() => { if (!create.isPending) close(); }} className="chat-create-dialog"
      footer={<div className="form-actions">
        <button type="button" className="button secondary" onClick={close} disabled={create.isPending}>{tr('Batal')}</button>
        <button type="submit" form="chat-create-form" className="button primary" disabled={!valid || create.isPending}>
          {create.isPending ? <Spinner /> : null}{tr(group ? 'Buat grup chat' : 'Mulai percakapan')}
        </button>
      </div>}>
      <form className="chat-create-form" id="chat-create-form" onSubmit={(event) => {
        event.preventDefault();
        if (valid && !create.isPending) create.mutate();
      }}>
        <fieldset disabled={create.isPending}>
          {group && <Field id="chat-group-name" label={tr('Nama grup chat')}>
            <input id="chat-group-name" value={title} maxLength={80} required onChange={(event) => setTitle(event.target.value)} />
          </Field>}
          <Field id="chat-people-search" label={tr('Cari pengguna')}>
            <input id="chat-people-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
          </Field>
          {directory.isPending ? <Loading label={tr('Memuat pengguna…')} /> : directory.isError ? (
            <ErrorState error={directory.error} retry={() => void directory.refetch()} />
          ) : visible.length ? <fieldset className="chat-people">
            <legend>{tr(group ? 'Pilih 2–19 anggota lain' : 'Pilih satu penerima')}</legend>
            {visible.map((person) => <label key={person.id}>
              <input type={group ? 'checkbox' : 'radio'} name="chat-recipient" checked={selected.includes(person.id)}
                disabled={group && selected.length === 19 && !selected.includes(person.id)} onChange={() => {
                  create.reset();
                  setSelected((current) => !group ? [person.id] : current.includes(person.id)
                    ? current.filter((id) => id !== person.id) : [...current, person.id]);
                }} />{person.name}
            </label>)}
          </fieldset> : <p className="muted">{tr('Tidak ada penerima yang cocok.')}</p>}
        </fieldset>
        {create.isError && <p role="alert" className="inline-error">{getErrorMessage(create.error)}</p>}
      </form>
    </Modal>
  );
}

function TicketThreadPanel({ id }: { id: string }) {
  const [dirty, setDirty] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const ticket = useQuery({
    queryKey: ['tickets', id],
    queryFn: ({ signal }) => read<Ticket>(`/tickets/${encodeURIComponent(id)}`, signal),
    refetchInterval: 30_000,
  });
  const comments = useTicketConversation(id, !!ticket.data, true);
  useTicketRead(ticket.data, comments.isSuccess);
  useUnsaved(dirty);
  const data = ticket.data;
  const readyId = data?.id;
  useEffect(() => { if (readyId) heading.current?.focus({ preventScroll: true }); }, [readyId]);
  const back = <Link className="chat-back icon-button" to="/chat" aria-label={tr('Kembali ke daftar chat')}>
    <ChevronLeft size={20} aria-hidden="true" />
  </Link>;

  if (!data || ticket.isError) return <>
    <Link className="chat-back text-button" to="/chat">{tr('Kembali ke daftar chat')}</Link>
    {ticket.isPending ? <Loading label={tr('Memuat detail tiket…')} /> :
      <ErrorState error={ticket.error} retry={() => void ticket.refetch()} />}
  </>;

  return <>
    <header className="chat-thread-header chat-ticket-header">
      {back}
      <Avatar name={data.requester.name} />
      <div className="chat-thread-identity">
        <div className="chat-thread-title">
          <strong>{data.requester.name}</strong>
          <Link className="chat-ticket-id" to={`/tickets/${id}`} state={{ from: ticketPath(id) }} aria-label={tr('Buka Detail Tiket')}>#{data.ticketNumber}</Link>
        </div>
        <h2 ref={heading} tabIndex={-1}>{data.subject}</h2>
      </div>
      <div className="chat-ticket-actions">
        <Badge value={data.status} />
      </div>
    </header>
    <div className="chat-ticket-conversation">
      <TicketConversation ticketId={id} comments={comments} onDirty={setDirty} inThread intro={
        <section className="chat-ticket-intro">
          <h3>{tr('Deskripsi kendala')}</h3>
          <p>{data.description}</p>
          {!!data.attachments?.length && <AttachmentGallery ticketId={id} images={data.attachments} />}
        </section>
      } />
    </div>
  </>;
}

function ThreadPanel({ thread, viewer, onExit }: {
  thread: ChatThread; viewer: string; onExit: (view: 'all' | 'archived' | 'deleted') => void;
}) {
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [showCalendar, setShowCalendar] = useState(false);
  const eventLink = params.get('event');
  const groupOwner = thread.ownerId === viewer;
  const confirm = useConfirm();
  const name = threadName(thread, viewer);
  const path = `/chat/${thread.id}`;
  const queryKey = ['chat', 'messages', viewer, thread.id, thread.joinedAfterSequence];
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ message: ChatMessage; body: string } | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const keepBottom = useRef(true);
  const oldDistance = useRef<number | null>(null);
  const request = useRef<{ body: string; id: string } | null>(null);
  const lastMarked = useRef(0);
  const messages = useInfiniteQuery({
    queryKey,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam, signal }) => read<ChatPage>(`${path}/messages${pageParam ? `?before=${pageParam}` : ''}`, signal),
    getNextPageParam: (page) => page.nextBefore ?? undefined,
    refetchInterval: 5000,
  });
  const accessLost = isAxiosError(messages.error) && messages.error.response?.status === 404;
  const groupInfoKey = ['chat', 'group-info', viewer, thread.id, thread.joinedAfterSequence];
  const groupInfo = useQuery({
    queryKey: groupInfoKey,
    queryFn: ({ signal }) => read<ChatGroupInfo>(path + '/group-info', signal),
    enabled: Boolean(thread.title) && !accessLost,
    refetchInterval: 15_000,
  });
  const refreshGroupInfo = () => client.invalidateQueries({ queryKey: groupInfoKey });
  const pinMessage = useMutation({
    mutationFn: (messageId: string | null) => write(path + '/pin', { message_id: messageId }, 'patch'),
    onSuccess: async (_, messageId) => { await refreshGroupInfo(); notify(tr(messageId ? 'Pesan disematkan.' : 'Sematan dilepas.')); },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  const items = accessLost ? [] : messages.data?.pages.slice().reverse().flatMap((page) => page.data) ?? [];
  const latest = items[items.length - 1]?.sequence ?? 0;
  const invalidateThreads = () => Promise.all([
    client.invalidateQueries({ queryKey: ['chat', 'threads', viewer] }),
    client.invalidateQueries({ queryKey: ['chat', 'unread', viewer] }),
  ]);
  const { mutate: markRead } = useMutation({
    mutationFn: (sequence: number) => write(`${path}/read`, { sequence }, 'patch'),
    onSuccess: invalidateThreads,
    retry: 1,
  });
  const send = useMutation({
    mutationFn: ({ body, id }: { body: string; id: string }) => write<ChatMessage>(`${path}/messages`, { body, client_id: id }),
    onSuccess: async () => {
      setDraft('');
      request.current = null;
      keepBottom.current = true;
      await Promise.all([client.invalidateQueries({ queryKey }), invalidateThreads()]);
    },
  });
  const editMessage = useMutation({
    mutationFn: ({ message, body }: { message: ChatMessage; body: string }) =>
      write<ChatMessage>(`${path}/messages/${message.id}`, { body: body.trim() }, 'patch'),
    onSuccess: async () => {
      await refreshChat(client, viewer, thread.id);
      setEditing(null);
      notify(tr('Pesan diperbarui.'));
    },
  });
  const deleteMessage = useMutation({
    mutationFn: (id: string) => api.delete(`${path}/messages/${id}`),
    onSuccess: async () => {
      await refreshChat(client, viewer, thread.id);
      titleRef.current?.focus({ preventScroll: true });
      notify(tr('Pesan dihapus.'));
    },
  });
  useUnsaved(draft.trim().length > 0 && !send.isPending);
  useEffect(() => { titleRef.current?.focus({ preventScroll: true }); }, []);
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    if (oldDistance.current !== null) {
      el.scrollTop = el.scrollHeight - oldDistance.current;
      oldDistance.current = null;
    } else if (keepBottom.current) el.scrollTop = el.scrollHeight;
  }, [items.length, latest]);
  useEffect(() => {
    const el = area.current;
    const markVisible = () => {
      const bottomVisible = el && el.scrollHeight - el.clientHeight - el.scrollTop < 48;
      if (latest > lastMarked.current && thread.unread && bottomVisible && document.visibilityState === 'visible') {
        lastMarked.current = latest;
        markRead(latest);
      }
    };
    markVisible();
    el?.addEventListener('scroll', markVisible);
    document.addEventListener('visibilitychange', markVisible);
    return () => {
      el?.removeEventListener('scroll', markVisible);
      document.removeEventListener('visibilitychange', markVisible);
    };
  }, [latest, thread.unread, markRead]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || send.isPending) return;
    if (request.current?.body !== body) request.current = { body, id: crypto.randomUUID() };
    send.mutate(request.current);
  }

  return (
    <>
      <ChatThreadHeader thread={thread} viewer={viewer} name={name} titleRef={titleRef} unavailable={accessLost} onExit={onExit} />
      {thread.title && !accessLost && <>
        <ChatGroupTools threadId={thread.id} owner={groupOwner} info={groupInfo.isError ? undefined : groupInfo.data}
          error={groupInfo.error} retry={() => void groupInfo.refetch()} openCalendar={() => setShowCalendar(true)} refresh={refreshGroupInfo} />
        {(showCalendar || eventLink) && <ChatCalendar key={eventLink ?? thread.id} thread={thread} viewer={viewer}
          initialMonth={eventLink ? params.get('month') ?? undefined : undefined} highlightedId={eventLink ?? undefined}
          close={() => {
            setShowCalendar(false);
            if (eventLink) setParams({ thread: thread.id }, { replace: true });
          }} />}
      </>}
      <div className="chat-stream" ref={area} role="region" tabIndex={0} aria-label={tr('Riwayat pesan')} onScroll={(event) => {
        const el = event.currentTarget;
        keepBottom.current = el.scrollHeight - el.clientHeight - el.scrollTop < 48;
      }}>
        {messages.isPending ? <Loading label={tr('Memuat pesan…')} /> : messages.isError && !items.length ? (
          <ErrorState error={messages.error} retry={() => void messages.refetch()} />
        ) : !items.length ? <Empty title={tr('Belum ada pesan.')} description={tr('Tulis pesan pertama untuk memulai.')} /> : (
          <>
            {messages.hasNextPage && <button type="button" className="button secondary chat-older" disabled={messages.isFetchingNextPage}
              onClick={() => {
                if (area.current) oldDistance.current = area.current.scrollHeight - area.current.scrollTop;
                void messages.fetchNextPage().then((result) => { if (result.isFetchNextPageError) oldDistance.current = null; });
              }}>{tr('Muat pesan sebelumnya')}</button>}
            {messages.isError && <p className="inline-error" role="alert">{tr('Riwayat pesan belum diperbarui.')}</p>}
            <ol className="chat-messages" role="log" aria-live={messages.isFetchingNextPage ? 'off' : 'polite'} aria-relevant="additions">
              {items.map((message) => <li className="chat-message" data-own={message.author.id === viewer} key={message.id}>
                <Avatar name={message.author.name} />
                <div>
                  <div className="chat-message-meta"><strong>{message.author.name}</strong>
                    <time dateTime={message.createdAt}>{date(message.createdAt, true)}</time>
                    {message.editedAt && !message.deletedAt && <span className="chat-meta">{tr('Diedit')}</span>}
                  {!message.deletedAt && (groupOwner || message.author.id === viewer) && <div className="chat-message-actions">
                    {groupOwner && <button type="button" className="icon-button"
                      aria-label={tr(groupInfo.data?.pinnedMessage?.id === message.id ? 'Lepas sematan' : 'Sematkan pesan')}
                      title={tr(groupInfo.data?.pinnedMessage?.id === message.id ? 'Lepas sematan' : 'Sematkan pesan')}
                      disabled={pinMessage.isPending || !groupInfo.isSuccess}
                      onClick={() => pinMessage.mutate(groupInfo.data?.pinnedMessage?.id === message.id ? null : message.id)}>
                      {groupInfo.data?.pinnedMessage?.id === message.id ? <PinOff size={14} aria-hidden="true" /> : <Pin size={14} aria-hidden="true" />}
                    </button>}
                    {message.author.id === viewer && <>
                    <button type="button" className="icon-button" aria-label={tr('Edit pesan')} title={tr('Edit pesan')}
                      onClick={() => { editMessage.reset(); setEditing({ message, body: message.body }); }}>
                      <Pencil size={14} aria-hidden="true" />
                    </button>
                    <button type="button" className="icon-button" aria-label={tr('Hapus pesan')} title={tr('Hapus pesan')}
                      disabled={deleteMessage.isPending} onClick={async () => {
                        deleteMessage.reset();
                        if (await confirm(tr('Isi pesan ini akan dihapus dari percakapan.'), { confirmLabel: tr('Hapus pesan') }))
                          deleteMessage.mutate(message.id);
                      }}><Trash2 size={14} aria-hidden="true" /></button>
                    </>}
                  </div>}
                  </div>
                  <p data-deleted={Boolean(message.deletedAt)}>{message.deletedAt ? tr('Pesan dihapus.') : message.body}</p>
                </div>
              </li>)}
            </ol>
          </>
        )}
      </div>
      <form className="chat-composer" onSubmit={submit}>
        <p className="chat-composer-context"><span aria-hidden="true" />{tr(thread.title ? 'Percakapan grup' : 'Percakapan pribadi')}</p>
        {send.isError && <p role="alert" className="inline-error">{getErrorMessage(send.error)}</p>}
        {deleteMessage.isError && <p role="alert" className="inline-error">{getErrorMessage(deleteMessage.error)}</p>}
        <label className="sr-only" htmlFor="chat-message">{tr('Tulis pesan')}</label>
        <textarea id="chat-message" rows={2} maxLength={4000} placeholder={tr('Tulis pesan…')} value={draft} readOnly={send.isPending || accessLost}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !event.ctrlKey && !event.altKey && !event.metaKey) {
              event.preventDefault();
              if (draft.trim() && !send.isPending && !(messages.isError && !items.length))
                event.currentTarget.form?.requestSubmit();
            }
          }}
          onChange={(event) => { setDraft(event.target.value); if (send.isError) send.reset(); }} />
        <div className="chat-composer-footer">
          <small>{tr('Enter untuk kirim · Shift+Enter untuk baris baru')}</small>
          <button type="submit" className="button primary" disabled={!draft.trim() || send.isPending || (messages.isError && !items.length)}>
            {send.isPending && <Spinner />}{tr('Kirim pesan')}
          </button>
        </div>
      </form>
      {editing && !accessLost && <Modal title={tr('Edit pesan')} onClose={() => { if (!editMessage.isPending) setEditing(null); }}
        footer={<div className="form-actions">
          <button type="button" className="button secondary" disabled={editMessage.isPending} onClick={() => setEditing(null)}>{tr('Batal')}</button>
          <button type="submit" form="chat-edit-message" className="button primary"
            disabled={editMessage.isPending || !editing.body.trim() || editing.body.trim() === editing.message.body}>
            {editMessage.isPending && <Spinner />}{tr('Simpan perubahan')}
          </button>
        </div>}>
        <form id="chat-edit-message" onSubmit={(event) => {
          event.preventDefault();
          if (!editMessage.isPending && editing.body.trim() && editing.body.trim() !== editing.message.body) editMessage.mutate(editing);
        }}>
          <Field id="chat-message-body" label={tr('Isi pesan')}>
            <textarea id="chat-message-body" rows={4} autoFocus maxLength={4000} required readOnly={editMessage.isPending}
              value={editing.body} onChange={(event) => setEditing({ ...editing, body: event.target.value })} />
          </Field>
          {editMessage.isError && <p role="alert" className="inline-error">{getErrorMessage(editMessage.error)}</p>}
        </form>
      </Modal>}
    </>
  );
}
