import { tr, useLanguage } from '../lib/i18n';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, Check, Clock3, Trash2 } from 'lucide-react';
import api, { getErrorMessage } from '../lib/api';
import { read, write } from '../lib/service';
import { date, type ReminderResponse, type TicketReminder } from '../lib/types';
import {
  Badge,
  Empty,
  ErrorState,
  Loading,
  notify,
  PageHeader,
  useConfirm,
} from '../components/ui';

export function RemindersPage() {
  useLanguage();
  const confirm = useConfirm();
  const [completed, setCompleted] = useState(false);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['reminders', 'list', completed],
    queryFn: ({ signal }) => read<ReminderResponse>(`/reminders?completed=${completed}`, signal),
    refetchInterval: 30_000,
  });
  const refresh = () => client.invalidateQueries({ queryKey: ['reminders'] });
  const update = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { completed?: boolean; due_at?: string } }) =>
      write(`/reminders/${id}`, data, 'patch'),
    onSuccess: async () => {
      notify(tr("Pengingat diperbarui."));
      await refresh();
    },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/reminders/${id}`),
    onSuccess: async () => {
      notify(tr("Pengingat dihapus."));
      await refresh();
    },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  const now = Date.now();
  const groups = completed
    ? [{ title: tr("Pengingat selesai"), items: query.data?.data ?? [] }]
    : [
        {
          title: tr("Perlu dicek sekarang"),
          items: (query.data?.data ?? []).filter((item) => new Date(item.dueAt).getTime() <= now),
        },
        {
          title: tr("Terjadwal"),
          items: (query.data?.data ?? []).filter((item) => new Date(item.dueAt).getTime() > now),
        },
      ];
  const render = (item: TicketReminder) => (
    <li
      key={item.id}
      className={`reminder-item ${!completed && new Date(item.dueAt).getTime() <= now ? 'due' : ''}`}
    >
      <AlarmClock size={20} className="reminder-icon" aria-hidden="true" />
      <div className="reminder-content">
        <Link to={`/tickets/${item.ticket.id}`} state={{ from: '/reminders' }}>
          {item.ticket.ticketNumber} · {item.ticket.subject}
        </Link>
        <time dateTime={item.dueAt}>{date(item.dueAt, true)}</time>
        {item.note && <p>{item.note}</p>}
        <Badge value={item.ticket.status} />
      </div>
      <div className="reminder-actions">
        {!completed ? (
          <>
            <button
              className="button secondary small"
              disabled={update.isPending}
              onClick={() => update.mutate({ id: item.id, data: { completed: true } })}
            >
              <Check size={14} aria-hidden="true" /> {tr(" Selesai")}</button>
            <button
              className="button secondary small"
              disabled={update.isPending}
              onClick={() =>
                update.mutate({
                  id: item.id,
                  data: { due_at: new Date(Date.now() + 86_400_000).toISOString() },
                })
              }
            >
              <Clock3 size={14} aria-hidden="true" /> {tr(" Tunda 1 hari")}</button>
          </>
        ) : (
          <button
            className="button secondary small"
            disabled={update.isPending}
            onClick={() =>
              update.mutate({
                id: item.id,
                data: { due_at: new Date(Date.now() + 3_600_000).toISOString() },
              })
            }
          >
            {tr("Ingatkan 1 jam lagi")}</button>
        )}
        <button
          className="icon-button"
          disabled={remove.isPending}
          aria-label={tr("Hapus pengingat {0}", item.ticket.ticketNumber)}
          onClick={async () => {
            if (
              await confirm(
                tr("Hapus pengingat {0}? Anda bisa menjadwalkannya lagi dari detail tiket.", item.ticket.ticketNumber),
                { title: tr("Hapus pengingat?"), confirmLabel: tr("Hapus Pengingat") },
              )
            )
              remove.mutate(item.id);
          }}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
  return (
    <>
      <PageHeader
        title={tr("Pengingat")}
        description={tr("Daftar pribadi untuk mengecek tiket. Status dibaca dan pengingat dikelola secara terpisah.")}
      />
      <div className="reminder-view-controls" role="group" aria-label={tr("Tampilkan pengingat")}>
        <button
          className={`button ${!completed ? 'primary' : 'secondary'}`}
          aria-pressed={!completed}
          onClick={() => setCompleted(false)}
        >
          {tr("Aktif")}{query.data?.dueCount ? ` · ${query.data.dueCount} perlu dicek` : ''}
        </button>
        <button
          className={`button ${completed ? 'primary' : 'secondary'}`}
          aria-pressed={completed}
          onClick={() => setCompleted(true)}
        >
          {tr("Selesai")}</button>
      </div>
      {query.isPending ? (
        <Loading label={tr("Memuat pengingat…")} />
      ) : query.isError ? (
        <ErrorState error={tr(query.error)} retry={() => void query.refetch()} />
      ) : !query.data?.data.length ? (
        <section className="card">
          <Empty
            title={completed ? tr("Belum ada pengingat selesai") : tr("Belum ada pengingat aktif")}
            description={tr("Buka detail tiket dan pilih waktu pada bagian Pengingat pribadi.")}
            action={
              <Link className="button secondary" to="/my-tickets">
                {tr("Buka Tiket Saya")}</Link>
            }
          />
        </section>
      ) : (
        groups
          .filter((group) => group.items.length)
          .map((group) => (
            <section className="card reminder-section" key={group.title}>
              <h2>
                {group.title} <span>{group.items.length}</span>
              </h2>
              <ul>{group.items.map(render)}</ul>
            </section>
          ))
      )}
    </>
  );
}
