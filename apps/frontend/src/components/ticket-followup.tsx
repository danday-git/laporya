import { tr, useLanguage } from '../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, Copy, Link2, Mail } from 'lucide-react';
import api, { getErrorMessage } from '../lib/api';
import { read, write, refreshData } from '../lib/service';
import { date, roles, type Ticket, type User, type RelatedTicket, type ReminderResponse } from '../lib/types';
import { Badge, ErrorState, Field, Loading, Modal, notify, Spinner, useConfirm } from './ui';

export function TicketParticipants({ ticketId }: { ticketId: string }) {
  useLanguage();
  const client = useQueryClient();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const queryKey = ['ticket-participants', ticketId];
  const endpoint = `/tickets/${ticketId}/participants`;
  const participants = useQuery({
    queryKey,
    queryFn: ({ signal }) => read<Pick<User, 'id' | 'name' | 'role'>[]>(endpoint, signal),
    enabled: open,
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.delete(`${endpoint}/${id}`),
    onSuccess: async () => {
      notify(tr('Akses tambahan dicabut.'));
      await client.invalidateQueries({ queryKey });
    },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  return (
    <details className="card followup-card ticket-participants" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{tr('Akses tambahan tiket')}</summary>
      {open && <>
        <p className="followup-intro">{tr('Akses ini diberikan lewat mention. Pencabutan tidak mengubah akses pelapor atau akses berdasarkan peran.')}</p>
        {participants.isPending ? <Loading /> : participants.isError ? (
          <ErrorState error={participants.error} retry={() => void participants.refetch()} />
        ) : participants.data.length ? (
          <ul className="related-ticket-list">
            {participants.data.map((user) => (
              <li key={user.id}>
                <span>{user.name} <small>{tr(roles[user.role])}</small></span>
                <button type="button" className="button secondary small" disabled={revoke.isPending} onClick={async () => {
                  if (await confirm(tr('Cabut akses tambahan {0} ke tiket ini?', user.name), {
                    title: tr('Cabut akses tiket?'), confirmLabel: tr('Cabut akses'),
                  })) revoke.mutate(user.id);
                }}>{tr('Cabut akses')}</button>
              </li>
            ))}
          </ul>
        ) : <p className="field-hint">{tr('Belum ada akses tambahan.')}</p>}
      </>}
    </details>
  );
}

export function useTicketRead(ticket: Ticket | undefined, ready: boolean) {
  const client = useQueryClient();
  const marked = useRef('');
  const mark = useMutation({
    mutationFn: (value: { id: string; version: number }) =>
      write<{ isUnread: boolean; version: number }>(`/tickets/${value.id}/read`, {
        version: value.version,
      }),
    onSuccess: async (state, value) => {
      client.setQueryData<Ticket>(['tickets', value.id], (current) =>
        current && current.version <= state.version
          ? { ...current, isUnread: state.isUnread }
          : current,
      );
      await Promise.all([
        client.invalidateQueries({
          predicate: (query) =>
            query.queryKey[0] === 'tickets' && ['mine', 'all'].includes(String(query.queryKey[1])),
        }),
        client.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
    onError: () => {
      marked.current = '';
      notify(tr("Status dibaca belum tersimpan. Muat ulang tiket untuk mencoba lagi."), true);
    },
  });
  const { mutate } = mark;
  const id = ticket?.id;
  const version = ticket?.version;
  const isUnread = ticket?.isUnread;
  useEffect(() => {
    if (!id || version === undefined || !ready || isUnread === false) return;
    const key = `${id}:${version}`;
    if (marked.current === key) return;
    marked.current = key;
    mutate({ id, version });
  }, [id, version, isUnread, ready, mutate]);
}

export function MarkUnreadButton({ ticket, from }: { ticket: Ticket; from: string }) {
  useLanguage();
  const client = useQueryClient();
  const navigate = useNavigate();
  const mutation = useMutation({
    mutationFn: () => write(`/tickets/${ticket.id}/unread`, {}),
    onSuccess: async () => {
      navigate(from);
      await refreshData(client);
      notify(tr("Tiket ditandai belum dibaca."));
    },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  return (
    <button
      className="button secondary small"
      onClick={() => mutation.mutate()}
      disabled={mutation.isPending}
    >
      <Mail size={14} aria-hidden="true" /> {tr(" Tandai belum dibaca")}</button>
  );
}

export const localDateTime = (value: Date) =>
  new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export function TicketFollowup({ ticket }: { ticket: Ticket }) {
  useLanguage();
  const client = useQueryClient();
  const location = useLocation();
  const [dueAt, setDueAt] = useState(() => localDateTime(new Date(Date.now() + 3_600_000)));
  const [note, setNote] = useState('');
  const [reference, setReference] = useState('');
  const [relation, setRelation] = useState('RELATED');
  const [timeError, setTimeError] = useState('');
  const [referenceError, setReferenceError] = useState('');
  const [copyFallback, setCopyFallback] = useState<{ value: string; label: string } | null>(null);
  const reminders = useQuery({
    queryKey: ['reminders', ticket.id],
    queryFn: ({ signal }) => read<ReminderResponse>(`/reminders?ticket_id=${ticket.id}`, signal),
    refetchInterval: 30_000,
  });
  const links = useQuery({
    queryKey: ['ticket-links', ticket.id],
    queryFn: ({ signal }) => read<RelatedTicket[]>(`/tickets/${ticket.id}/links`, signal),
  });
  const reminder = useMutation({
    mutationFn: () =>
      write('/reminders', { ticket_id: ticket.id, due_at: new Date(dueAt).toISOString(), note }),
    onSuccess: async () => {
      setNote('');
      notify(tr("Pengingat pribadi berhasil dijadwalkan."));
      await client.invalidateQueries({ queryKey: ['reminders'] });
    },
  });
  const connect = useMutation({
    mutationFn: () => write(`/tickets/${ticket.id}/links`, { reference, relation }),
    onSuccess: async () => {
      setReference('');
      notify(tr("Tautan antar tiket tersimpan."));
      await refreshData(client);
    },
  });
  const disconnect = useMutation({
    mutationFn: (id: string) => api.delete(`/tickets/${ticket.id}/links/${id}`),
    onSuccess: async () => {
      notify(tr("Tautan antar tiket dilepas."));
      await refreshData(client);
    },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify(tr("{0} disalin.", label));
    } catch {
      setCopyFallback({ value, label });
    }
  };
  return (
    <>
      <div className="ticket-followup-grid">
        <section className="card followup-card" aria-label={tr("Pengingat tiket")}>
          <h2>
            <AlarmClock size={17} aria-hidden="true" /> {tr(" Pengingat pribadi")}</h2>
          <p className="followup-intro">
            {tr("Jadwalkan waktu untuk mengecek tiket. Membaca tiket tidak menghapus pengingat ini.")}</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const time = new Date(dueAt).getTime();
              if (!dueAt || !Number.isFinite(time) || time <= Date.now()) {
                document.getElementById('reminder-time')?.focus();
                setTimeError(
                  tr("Pilih tanggal dan jam yang belum lewat agar pengingat bisa dijadwalkan."),
                );
                return;
              }
              setTimeError('');
              reminder.mutate();
            }}
            noValidate
          >
            <Field id="reminder-time" label={tr("Ingatkan pada")} error={tr(timeError)}>
              <input
                id="reminder-time"
                type="datetime-local"
                value={dueAt}
                onChange={(event) => {
                  setDueAt(event.target.value);
                  setTimeError('');
                  reminder.reset();
                }}
                required
                aria-invalid={!!timeError}
                aria-describedby={timeError ? 'reminder-time-error' : undefined}
                disabled={reminder.isPending}
              />
            </Field>
            <div className="reminder-presets">
              <button
                type="button"
                className="text-button"
                disabled={reminder.isPending}
                onClick={() => setDueAt(localDateTime(new Date(Date.now() + 3_600_000)))}
              >
                {tr("1 jam lagi")}</button>
              <button
                type="button"
                className="text-button"
                disabled={reminder.isPending}
                onClick={() => {
                  const tomorrow = new Date();
                  tomorrow.setDate(tomorrow.getDate() + 1);
                  tomorrow.setHours(9, 0, 0, 0);
                  setDueAt(localDateTime(tomorrow));
                }}
              >
                {tr("Besok pukul 09.00")}</button>
            </div>
            <Field id="reminder-note" label={tr("Catatan (opsional)")}>
              <input
                id="reminder-note"
                value={note}
                maxLength={300}
                onChange={(event) => setNote(event.target.value)}
                placeholder={tr("Contoh: konfirmasi ke pelapor")}
                disabled={reminder.isPending}
              />
            </Field>
            {reminder.isError && (
              <p className="inline-error" role="alert">
                {getErrorMessage(reminder.error)}
              </p>
            )}
            <button className="button primary" disabled={reminder.isPending}>
              {reminder.isPending ? <Spinner /> : <AlarmClock size={15} aria-hidden="true" />}{' '}
              {tr("Jadwalkan Pengingat")}</button>
          </form>
          {reminders.isError && (
            <p className="inline-error" role="alert">
              {getErrorMessage(reminders.error)}
            </p>
          )}
          {!!reminders.data?.data.length && (
            <div className="ticket-reminder-summary">
              <strong>{reminders.data.data.length} {tr(" pengingat aktif untuk tiket ini")}</strong>
              {reminders.data.data.map((item) => (
                <p key={item.id}>
                  {date(item.dueAt, true)}
                  {item.note ? ` · ${item.note}` : ''}
                </p>
              ))}
              <Link to="/reminders">{tr("Kelola semua pengingat")}</Link>
            </div>
          )}
        </section>
        <section className="card followup-card" aria-label={tr("Tiket terkait")}>
          <h2>
            <Link2 size={17} aria-hidden="true" /> {tr(" Tiket terkait")}</h2>
          <p className="followup-intro">
            {tr("Hubungkan kejadian berulang ke issue sebelumnya untuk membandingkan penanganannya.")}</p>
          <div className="ticket-copy-actions">
            <code>{ticket.ticketNumber}</code>
            <button
              className="button secondary small"
              onClick={() => void copy(ticket.ticketNumber, tr("Nomor tiket"))}
            >
              <Copy size={13} aria-hidden="true" /> {tr(" Salin Nomor")}</button>
            <button
              className="button secondary small"
              onClick={() =>
                void copy(`${window.location.origin}/tickets/${ticket.id}`, tr("Tautan tiket"))
              }
            >
              <Copy size={13} aria-hidden="true" /> {tr(" Salin Tautan")}</button>
          </div>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!reference.trim()) {
                document.getElementById('ticket-reference')?.focus();
                setReferenceError(tr("Masukkan nomor, ID, atau tautan tiket yang ingin dihubungkan."));
                return;
              }
              setReferenceError('');
              connect.mutate();
            }}
          >
            <Field
              id="ticket-reference"
              label={tr("Nomor, ID, atau tautan tiket")}
              error={tr(referenceError)}
            >
              <input
                id="ticket-reference"
                name="ticket-reference"
                autoComplete="off"
                value={reference}
                onChange={(event) => {
                  setReference(event.target.value);
                  setReferenceError('');
                  connect.reset();
                }}
                maxLength={500}
                placeholder={tr("HD-1024 atau tempel tautan tiket")}
                required
                aria-invalid={!!referenceError}
                aria-describedby={referenceError ? 'ticket-reference-error' : undefined}
                disabled={connect.isPending}
              />
            </Field>
            <Field id="ticket-relation" label={tr("Hubungan")}>
              <select
                id="ticket-relation"
                value={relation}
                onChange={(event) => setRelation(event.target.value)}
                disabled={connect.isPending}
              >
                <option value="RELATED">{tr("Terkait")}</option>
                <option value="RECURRENCE">{tr("Kejadian berulang")}</option>
              </select>
            </Field>
            {connect.isError && (
              <p className="inline-error" role="alert">
                {getErrorMessage(connect.error)}
              </p>
            )}
            <button className="button secondary" disabled={connect.isPending}>
              {connect.isPending ? <Spinner /> : <Link2 size={15} aria-hidden="true" />} {tr(" Hubungkan Tiket")}</button>
          </form>
          {links.isPending ? (
            <Loading label={tr("Memuat tiket terkait…")} />
          ) : links.isError ? (
            <ErrorState error={tr(links.error)} retry={() => void links.refetch()} />
          ) : (
            <ul className="related-ticket-list">
              {links.data?.map((item) => (
                <li key={item.id}>
                  <div>
                    <small>
                      {item.relation === 'RECURRENCE' ? tr("Kejadian berulang") : tr("Terkait")}
                    </small>
                    <Link
                      to={`/tickets/${item.ticket.id}`}
                      state={{ from: location.pathname, returnState: location.state }}
                    >
                      {item.ticket.ticketNumber} · {item.ticket.subject}
                    </Link>
                    <Badge value={item.ticket.status} />
                  </div>
                  {item.canRemove && (
                    <button
                      className="text-button"
                      disabled={disconnect.isPending}
                      aria-label={tr("Lepaskan tautan {0}", item.ticket.ticketNumber)}
                      onClick={() => disconnect.mutate(item.id)}
                    >
                      {tr("Lepaskan")}</button>
                  )}
                </li>
              ))}
              {!links.data?.length && <li className="muted">{tr("Belum ada tiket yang dihubungkan.")}</li>}
            </ul>
          )}
        </section>
      </div>
      {copyFallback && (
        <Modal
          title={tr("Salin {0}", copyFallback.label.toLowerCase())}
          footer={
            <div className="form-actions">
              <button className="button secondary" onClick={() => setCopyFallback(null)}>
                {tr("Tutup")}</button>
            </div>
          }
          onClose={() => setCopyFallback(null)}
        >
          <p className="muted">
            {tr("Penyalinan otomatis belum tersedia di browser ini. Pilih teks berikut, lalu gunakan menu Salin atau Ctrl/Cmd+C.")}</p>
          <Field id="manual-copy" label={tr(copyFallback.label)}>
            <input
              id="manual-copy"
              value={copyFallback.value}
              readOnly
              onFocus={(event) => event.currentTarget.select()}
            />
          </Field>
        </Modal>
      )}
    </>
  );
}
