import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import api, { getErrorMessage } from '../lib/api';
import { jakartaDateTime, type ChatEvent, type ChatThread } from '../lib/chat';
import { tr, useLanguage } from '../lib/i18n';
import { read, write } from '../lib/service';
import { ErrorState, Field, Loading, Modal, notify, Spinner, useConfirm } from './ui';

const dayMs = 86_400_000;
const earliestMonth = '1900-01';
const latestMonth = '9998-12';
const monthDate = (value: string) => new Date(value + '-01T00:00:00Z');
const monthAt = (date: Date, offset = 0) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1)).toISOString().slice(0, 7);
const wibInstant = (value: string) => new Date(value + ':00+07:00').toISOString();

export function ChatCalendar({ thread, viewer, initialMonth, highlightedId, close }: {
  thread: ChatThread; viewer: string; initialMonth?: string; highlightedId?: string; close: () => void;
}) {
  const locale = useLanguage();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const today = jakartaDateTime(new Date()).slice(0, 10);
  const [month, setMonth] = useState(initialMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(initialMonth)
    && initialMonth >= earliestMonth && initialMonth <= latestMonth ? initialMonth : today.slice(0, 7));
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<ChatEvent | 'new' | null>(null);
  const monthStart = monthDate(month);
  const nextMonth = monthAt(monthStart, 1);
  const path = '/chat/' + thread.id + '/events';
  const key = ['chat', 'events', viewer, thread.id];
  const events = useQuery({
    queryKey: [...key, month],
    queryFn: ({ signal }) => read<ChatEvent[]>(path + '?' + new URLSearchParams({
      from: wibInstant(month + '-01T00:00'), to: wibInstant(nextMonth + '-01T00:00'),
    }), signal),
    refetchInterval: 15_000,
  });
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: key }),
    queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  ]);
  const cancel = useMutation({
    mutationFn: (id: string) => api.delete(path + '/' + id),
    onSuccess: async () => { notify(tr('Acara dibatalkan.')); await refresh(); },
  });
  const monthFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
  const labelMonth = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(monthStart);
  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
  const weekdays = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const firstColumn = (monthStart.getUTCDay() + 6) % 7;
  const days = Math.round((monthDate(nextMonth).getTime() - monthStart.getTime()) / dayMs);
  const occursOn = (event: ChatEvent, date: string) => {
    const midnight = Date.parse(date + 'T00:00:00+07:00');
    return Date.parse(event.startsAt) < midnight + dayMs && Date.parse(event.endsAt) > midnight;
  };
  const rows = events.data?.filter((event) => !selected || occursOn(event, selected));
  const viewMonth = (offset: number) => { setMonth(monthAt(monthStart, offset)); setSelected(null); };
  return <>
    <Modal title={tr('Kalender grup')} onClose={close} className="chat-calendar-dialog"
      footer={<div className="form-actions">
        <button type="button" className="button secondary" onClick={close}>{tr('Tutup')}</button>
        <button type="button" className="button primary" onClick={() => setEditing('new')}>
          <Plus size={16} aria-hidden="true" /> {tr('Buat acara')}
        </button>
      </div>}>
      <div className="chat-cal-nav">
        <button type="button" className="icon-button" aria-label={tr('Bulan sebelumnya')} disabled={month <= earliestMonth}
          onClick={() => viewMonth(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
        <strong aria-live="polite">{labelMonth}</strong>
        <button type="button" className="icon-button" aria-label={tr('Bulan berikutnya')} disabled={month >= latestMonth}
          onClick={() => viewMonth(1)}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
      <div className="chat-cal-grid">
        {Array.from({ length: 7 }, (_, column) => <span key={'weekday-' + column}>{weekdays.format(Date.UTC(2024, 0, 1 + column))}</span>)}
        {Array.from({ length: firstColumn }, (_, i) => <span key={'pad-' + i} aria-hidden="true" />)}
        {Array.from({ length: days }, (_, i) => {
          const day = month + '-' + String(i + 1).padStart(2, '0');
          const count = events.data?.filter((event) => occursOn(event, day)).length ?? 0;
          const label = monthFormat.format(monthStart.getTime() + i * dayMs);
          return <button key={day} type="button" aria-current={day === today ? 'date' : undefined} aria-pressed={day === selected}
            aria-label={count ? tr('{0}, {1} acara', label, count) : label} onClick={() => setSelected((current) => current === day ? null : day)}>
            {i + 1}{count > 0 && <span aria-hidden="true" className="chat-cal-dot" />}
          </button>;
        })}
      </div>
      {selected && <button className="text-button" type="button" onClick={() => setSelected(null)}>{tr('Tampilkan semua acara bulan ini')}</button>}
      {events.isPending ? <Loading label={tr('Memuat acara…')} /> : events.isError ?
        <ErrorState error={events.error} retry={() => void events.refetch()} /> :
        rows?.length ? <ul className="chat-cal-events">
          {rows.map((event) => {
            const canManage = viewer === event.creatorId || viewer === thread.ownerId;
            const names = thread.members.filter(({ id }) => event.recipientIds.includes(id)).map(({ name }) => name);
            return <li key={event.id} data-highlighted={highlightedId === event.id}>
              <strong>{event.title}</strong>
              <time dateTime={event.startsAt}>{time.format(new Date(event.startsAt))} – {time.format(new Date(event.endsAt))} WIB</time>
              {event.description && <p>{event.description}</p>}
              <small>{event.reminderMinutes ? tr('{0} menit sebelum mulai', event.reminderMinutes) : tr('Saat acara dimulai')} · {event.notifyAll ?
                tr('Semua anggota') : names.join(', ') || tr('Tidak ada penerima aktif')}</small>
              {canManage && <div className="chat-cal-actions">
                {Date.parse(event.startsAt) > Date.now() && <button type="button" className="text-button" onClick={() => setEditing(event)}>{tr('Edit acara')}</button>}
                <button type="button" className="text-button" disabled={cancel.isPending} onClick={async () => {
                  if (await confirm(tr('Batalkan acara {0} beserta pengingatnya?', event.title), { confirmLabel: tr('Batalkan acara') }))
                    cancel.mutate(event.id);
                }}>{tr('Batalkan acara')}</button>
              </div>}
            </li>;
          })}
        </ul> : <p className="muted">{tr('Belum ada acara pada rentang ini.')}</p>}
      {cancel.isError && <p className="inline-error" role="alert">{getErrorMessage(cancel.error)}</p>}
    </Modal>
    {editing && <ChatEventForm path={path} members={thread.members} event={editing === 'new' ? undefined : editing}
      day={selected ?? (today.startsWith(month) ? today : month + '-01')} close={() => setEditing(null)}
      onSaved={async (event) => { setMonth(jakartaDateTime(event.startsAt).slice(0, 7)); setSelected(null); setEditing(null); await refresh(); }} />}
  </>;
}

function ChatEventForm({ path, members, event, day, close, onSaved }: {
  path: string; members: ChatThread['members']; event?: ChatEvent; day: string;
  close: () => void; onSaved: (event: ChatEvent) => Promise<void>;
}) {
  const id = useId();
  const [title, setTitle] = useState(event?.title ?? '');
  const [description, setDescription] = useState(event?.description ?? '');
  const initialStart = day > jakartaDateTime(new Date()).slice(0, 10) ? day + 'T09:00' : '';
  const [start, setStart] = useState(event ? jakartaDateTime(event.startsAt) : initialStart);
  const [end, setEnd] = useState(event ? jakartaDateTime(event.endsAt) : initialStart ? day + 'T10:00' : '');
  const [minutes, setMinutes] = useState(String(event?.reminderMinutes ?? 30));
  const [all, setAll] = useState(event?.notifyAll ?? true);
  const [recipients, setRecipients] = useState(event?.recipientIds ?? []);
  const active = members.filter((member) => member.isActive);
  const selected = recipients.filter((recipient) => active.some((member) => member.id === recipient));
  const valid = Boolean(title.trim() && start && end > start && minutes !== '' && (all || selected.length));
  const save = useMutation({
    mutationFn: () => write<ChatEvent>(event ? path + '/' + event.id : path, {
      title: title.trim(), description: description.trim(), starts_at: wibInstant(start), ends_at: wibInstant(end),
      reminder_minutes: Number(minutes), notify_all: all, recipient_ids: all ? [] : selected,
    }, event ? 'patch' : 'post'),
    onSuccess: async (saved) => { notify(tr('Jadwal disimpan.')); await onSaved(saved); },
  });
  const submit = (formEvent: FormEvent) => {
    formEvent.preventDefault();
    if (valid && !save.isPending) save.mutate();
  };
  return <Modal title={tr(event ? 'Edit acara' : 'Buat acara')} onClose={() => { if (!save.isPending) close(); }}
    footer={<div className="form-actions">
      <button type="button" className="button secondary" disabled={save.isPending} onClick={close}>{tr('Batal')}</button>
      <button type="submit" form={id} className="button primary" disabled={!valid || save.isPending}>
        {save.isPending && <Spinner />}{tr('Simpan jadwal')}
      </button>
    </div>}>
    <form id={id} onSubmit={submit}>
      <fieldset className="chat-event-fields" disabled={save.isPending}>
        <Field id={id + '-title'} label={tr('Judul acara')}>
          <input id={id + '-title'} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} required autoFocus />
        </Field>
        <Field id={id + '-description'} label={tr('Deskripsi acara')}>
          <textarea id={id + '-description'} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1500} rows={2} />
        </Field>
        <div className="chat-event-times">
          <Field id={id + '-start'} label={tr('Mulai (WIB)')}><input id={id + '-start'} type="datetime-local" min={jakartaDateTime(new Date())} value={start} required onChange={(e) => setStart(e.target.value)} /></Field>
          <Field id={id + '-end'} label={tr('Selesai (WIB)')} hint={end && start && end <= start ? tr('Waktu selesai harus setelah waktu mulai.') : undefined}>
            <input id={id + '-end'} type="datetime-local" min={start || undefined} value={end} required onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <Field id={id + '-reminder'} label={tr('Pengingat (menit sebelum mulai)')} hint={tr('Isi 0 untuk mengingatkan saat acara dimulai.')}>
          <input id={id + '-reminder'} type="number" min={0} max={10080} required value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </Field>
        <Field id={id + '-audience'} label={tr('Penerima pengingat')}>
          <select id={id + '-audience'} value={all ? 'all' : 'selected'} onChange={(e) => setAll(e.target.value === 'all')}>
            <option value="all">{tr('Semua anggota')}</option>
            <option value="selected">{tr('Anggota tertentu')}</option>
          </select>
        </Field>
        {!all && <fieldset className="chat-event-recipients">
          <legend>{tr('Pilih penerima pengingat')}</legend>
          {active.map((member) => <label key={member.id}>
            <input type="checkbox" checked={selected.includes(member.id)} onChange={(e) => {
              const checked = e.target.checked;
              setRecipients((current) => checked ? [...current, member.id] : current.filter((value) => value !== member.id));
            }} /> {member.name}
          </label>)}
        </fieldset>}
      </fieldset>
      {save.isError && <p className="inline-error" role="alert">{getErrorMessage(save.error)}</p>}
    </form>
  </Modal>;
}
