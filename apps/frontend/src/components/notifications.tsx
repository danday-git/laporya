import { tr, useLanguage } from '../lib/i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { Bell, CalendarDays, CheckCheck, MessageCircle, AtSign, ArrowUpRight, X } from 'lucide-react';
import { useMutation, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDismissible } from '../lib/use-dismissible';
import { getErrorMessage } from '../lib/api';
import { read, write } from '../lib/service';
import { jakartaDateTime } from '../lib/chat';
import { date, type Notification } from '../lib/types';
import { Empty, Loading, notify, Spinner } from './ui';

type NotificationResponse = { data: Notification[]; unreadCount: number; nextCursor: string | null };

export function NotificationButton() {
  useLanguage();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useDismissible<HTMLDivElement>(open, (reason) => {
    setOpen(false);
    if (reason === 'escape') trigger.current?.focus();
  });
  useEffect(() => setOpen(false), [location.pathname, location.search]);
  const query = useInfiniteQuery({
    queryKey: ['notifications'],
    initialPageParam: null as string | null,
    queryFn: ({ signal, pageParam }) => read<NotificationResponse>(`/notifications${pageParam ? `?cursor=${pageParam}` : ''}`, signal),
    getNextPageParam: (last) => last.nextCursor,
    refetchInterval: 30_000,
  });
  const refresh = () => client.invalidateQueries({ queryKey: ['notifications'] });
  const markOne = useMutation({
    mutationFn: (id: string) => write(`/notifications/${id}/read`, {}, 'patch'),
    onSuccess: refresh,
    onError: (error) => notify(getErrorMessage(error), true),
  });
  const markAll = useMutation({
    mutationFn: () => write('/notifications/read-all', {}),
    onSuccess: async () => {
      setOpen(false);
      notify(tr("Semua notifikasi ditandai sudah dibaca."));
      await refresh();
    },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  const notifications = query.data?.pages.flatMap((page) => page.data) ?? [];
  const unreadCount = query.data?.pages[0]?.unreadCount ?? 0;
  return (
    <div className="notification-menu" ref={popup}>
      <button
        ref={trigger}
        className="icon-button notification-trigger"
        aria-label={tr("Notifikasi{0}", unreadCount ? tr(", {0} belum dibaca", unreadCount) : '')}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        title={tr("Notifikasi")}
        onClick={() => {
          setOpen((value) => !value);
          if (!open) void query.refetch();
        }}
      >
        <Bell size={18} aria-hidden="true" />
        {!!unreadCount && (
          <span className="notification-count">{unreadCount > 9 ? '9+' : unreadCount}</span>
        )}
      </button>
      {open && (
        <section id={panelId} className="notification-panel" role="dialog" aria-label={tr("Notifikasi")}>
          <header>
            <div>
              <strong>{tr("Notifikasi")}</strong>
              <span>{unreadCount ? tr("{0} belum dibaca", unreadCount) : tr("Semua sudah dibaca")}</span>
            </div>
            {unreadCount > 0 && (
              <button
                className="text-button"
                onClick={() => markAll.mutate()}
                disabled={markAll.isPending}
              >
                {markAll.isPending ? <Spinner /> : <CheckCheck size={14} aria-hidden="true" />}
                {markAll.isPending ? tr("Menandai…") : tr("Tandai semua dibaca")}
              </button>
            )}
            <button
              className="icon-button"
              aria-label={tr("Tutup notifikasi")}
              onClick={() => {
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              <X size={17} aria-hidden="true" />
            </button>
          </header>
          <div className="notification-list">
            {query.isPending ? (
              <Loading label={tr("Memuat notifikasi…")} />
            ) : query.isError ? (
              <div className="notification-error" role="alert">
                {getErrorMessage(query.error)}
                <button className="text-button" onClick={() => void query.refetch()}>
                  {tr("Coba lagi")}</button>
              </div>
            ) : notifications.length ? (
              notifications.map((item) => {
                const event = item.chatEvent;
                const Icon = event ? CalendarDays :
                  item.kind === 'MENTION'
                    ? AtSign
                    : item.kind === 'TICKET_UPDATED'
                      ? Bell
                      : MessageCircle;
                return (
                  <button
                    key={item.id}
                    className={`notification-item ${item.readAt ? '' : 'unread'}`}
                    onClick={() => {
                      if (!item.readAt) markOne.mutate(item.id);
                      setOpen(false);
                      if (event) navigate('/chat?' + new URLSearchParams({
                        thread: event.threadId, event: event.id, month: jakartaDateTime(event.startsAt).slice(0, 7),
                      }));
                      else if (item.ticket) navigate(`/tickets/${item.ticket.id}`);
                    }}
                  >
                    <span className="notification-item-icon">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <span className="notification-item-content">
                      <strong>{event ? tr('Pengingat acara: {0}', event.title) : item.title}</strong>
                      <span>{event ? event.thread.title : item.message}</span>
                      <time dateTime={item.createdAt}>{date(item.createdAt, true)}</time>
                    </span>
                    <ArrowUpRight size={14} className="notification-arrow" aria-hidden="true" />
                  </button>
                );
              })
            ) : (
              <Empty
                title={tr("Belum ada notifikasi")}
                description={tr("Update tiket dan mention akan muncul di sini.")}
              />
            )}
          </div>
          {query.hasNextPage && <button className="text-button" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
            {query.isFetchingNextPage ? tr("Memuat…") : tr("Muat notifikasi sebelumnya")}
          </button>}
        </section>
      )}
    </div>
  );
}
