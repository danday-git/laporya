import { tr, useLanguage } from '../lib/i18n';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  CalendarDays, Check, Clock3, Download, ExternalLink, Pause, Play, Plus, RotateCcw, Trash2,
} from 'lucide-react';
import api, { getErrorMessage } from '../lib/api';
import { write } from '../lib/service';
import type { PersonalTask, TasksResponse } from '../lib/types';
import { Empty, ErrorState, Field, Loading, notify, PageHeader, useConfirm } from '../components/ui';

const schema = z.object({
  title: z.string().trim().min(1, 'Judul task wajib diisi.').max(160, 'Judul maksimal 160 karakter.'),
  source_url: z.union([z.literal(''), z.string().url('Masukkan URL sumber yang valid.').refine((value) => /^https?:\/\//i.test(value), 'Gunakan tautan HTTP atau HTTPS.')]),
  scheduled_start: z.string(),
  scheduled_end: z.string(),
  reminder_choice: z.string(),
  reminder_custom: z.string(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']),
}).superRefine((value, ctx) => {
  if (!!value.scheduled_start !== !!value.scheduled_end) {
    ctx.addIssue({ code: 'custom', path: ['scheduled_end'], message: 'Isi waktu mulai dan selesai, atau kosongkan keduanya.' });
  }
  if (value.scheduled_start && value.scheduled_end && value.scheduled_start >= value.scheduled_end) {
    ctx.addIssue({ code: 'custom', path: ['scheduled_end'], message: 'Waktu selesai harus setelah waktu mulai.' });
  }
  if (value.reminder_choice === 'custom' && (!Number(value.reminder_custom) || Number(value.reminder_custom) < 1)) {
    ctx.addIssue({ code: 'custom', path: ['reminder_custom'], message: 'Masukkan pengingat minimal 1 menit.' });
  }
});
type Values = z.infer<typeof schema>;
const defaults: Values = { title: '', source_url: '', scheduled_start: '', scheduled_end: '', reminder_choice: '', reminder_custom: '15', priority: 'MEDIUM' };
const localInput = (value: string | null) => value ? new Date(new Date(value).getTime() + 7 * 3_600_000).toISOString().slice(0, 16) : '';
const toIso = (value: string) => value ? new Date(`${value}:00+07:00`).toISOString() : undefined;
const wibCalendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' });
const wibDate = (value: Date) => wibCalendar.format(value);
function scheduleLabel(start: string, end: string, locale: string) {
  const startDate = new Date(start);
  const endDate = new Date(end);
  const dateTime = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' });
  const endFormat = wibDate(startDate) === wibDate(endDate)
    ? new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Jakarta', timeStyle: 'short' })
    : dateTime;
  return `${dateTime.format(startDate)} – ${endFormat.format(endDate)} WIB`;
}
const duration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours}j ${minutes}m` : `${minutes}m`;
};
const taskSeconds = (task: PersonalTask, now: number) => task.actualDurationSeconds + (task.timerStartedAt ? Math.max(0, Math.floor((now - new Date(task.timerStartedAt).getTime()) / 1000)) : 0);
const filterParams = (filters: Record<string, string>) => new URLSearchParams(Object.fromEntries(Object.entries(filters).filter(([, value]) => value))).toString();

export function TasksPage() {
  const locale = useLanguage();
  const confirm = useConfirm();
  const client = useQueryClient();
  const [period, setPeriod] = useState('all');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<PersonalTask | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const formTrigger = useRef<HTMLButtonElement>(null);
  const [now, setNow] = useState(Date.now());
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: defaults, mode: 'onBlur' });
  const start = form.watch('scheduled_start');
  const errors = form.formState.errors;
  const today = wibDate(new Date(now));
  const filters = useMemo(() => {
    let from = ''; let to = '';
    if (period === 'today') from = to = today;
    if (period === 'week') {
      const current = new Date(`${today}T12:00:00+07:00`);
      const mondayOffset = (current.getUTCDay() + 6) % 7;
      from = wibDate(new Date(current.getTime() - mondayOffset * 86_400_000));
      to = wibDate(new Date(new Date(`${from}T12:00:00+07:00`).getTime() + 6 * 86_400_000));
    }
    if (period === 'month') {
      from = `${today.slice(0, 7)}-01`;
      const [year, month] = today.split('-').map(Number);
      to = wibDate(new Date(Date.UTC(year, month, 0, 12)));
    }
    if (period === 'custom') ({ from, to } = custom);
    return { from, to, status, priority };
  }, [period, custom, status, priority, today]);
  const params = filterParams(filters);
  const query = useQuery({
    queryKey: ['tasks', params, page],
    queryFn: async ({ signal }) =>
      (await api.get<TasksResponse>(`/tasks?page=${page}&limit=100${params ? `&${params}` : ''}`, { signal })).data,
    refetchInterval: 30_000,
  });
  useEffect(() => {
    if (query.data && page > query.data.totalPages && page > 1)
      setPage(Math.max(1, query.data.totalPages));
  }, [query.data, page]);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(timer); }, []);
  const refresh = async () => client.invalidateQueries({ queryKey: ['tasks'] });
  const save = useMutation({
    mutationFn: (value: Values) => {
      const reminder = value.reminder_choice === '30' || value.reminder_choice === '60' ? Number(value.reminder_choice) : value.reminder_choice === 'custom' ? Number(value.reminder_custom) : null;
      const body = {
        title: value.title,
        source_url: value.source_url || null,
        scheduled_start: toIso(value.scheduled_start) ?? null,
        scheduled_end: toIso(value.scheduled_end) ?? null,
        reminder_minutes: value.scheduled_start ? reminder : null,
        priority: value.priority,
      };
      return editing ? write(`/tasks/${editing.id}`, body, 'patch') : write('/tasks', body);
    },
    onSuccess: async () => {
      notify(editing ? tr('Task berhasil diperbarui.') : tr('Task berhasil dibuat.'));
      closeForm();
      await refresh();
    },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  const action = useMutation({
    mutationFn: async ({ task, kind, pauseCurrent = false }: { task: PersonalTask; kind: string; pauseCurrent?: boolean }) => {
      if (kind === 'start') return write(`/tasks/${task.id}/timer/start`, { pause_current: pauseCurrent });
      if (kind === 'pause' || kind === 'complete' || kind === 'reopen') return write(`/tasks/${task.id}/${kind === 'pause' ? 'timer/pause' : kind}`,
        kind === 'pause' ? {} : {}, 'post');
      if (kind === 'delete') return api.delete(`/tasks/${task.id}`);
      return null;
    },
    onSuccess: async () => { await refresh(); },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  const correct = useMutation({
    mutationFn: ({ task, minutes }: { task: PersonalTask; minutes: number }) => write(`/tasks/${task.id}/duration`, { actual_duration_seconds: Math.round(minutes * 60) }, 'patch'),
    onSuccess: async () => { notify(tr('Durasi aktual diperbarui.')); await refresh(); },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  const beginEdit = (task: PersonalTask) => {
    setEditing(task); setFormOpen(true);
    form.reset({ title: task.title, source_url: task.sourceUrl ?? '', scheduled_start: localInput(task.scheduledStart), scheduled_end: localInput(task.scheduledEnd), reminder_choice: task.reminderMinutes === 30 || task.reminderMinutes === 60 ? String(task.reminderMinutes) : task.reminderMinutes ? 'custom' : '', reminder_custom: String(task.reminderMinutes ?? 15), priority: task.priority });
    window.setTimeout(() => document.getElementById('task-title')?.focus(), 0);
  };
  const closeForm = () => {
    form.reset(defaults);
    setEditing(null);
    setFormOpen(false);
    formTrigger.current?.focus();
  };
  const startTask = async (task: PersonalTask) => {
    const current = query.data?.activeTimer;
    const pauseCurrent = current && current.id !== task.id
      ? await confirm(tr('Timer “{0}” masih berjalan. Jeda timer itu dan mulai task ini?', current.title), { title: tr('Pindah timer?'), confirmLabel: tr('Jeda dan mulai') })
      : false;
    if (current && current.id !== task.id && !pauseCurrent) return;
    action.mutate({ task, kind: 'start', pauseCurrent: Boolean(pauseCurrent) });
  };
  const removeTask = async (task: PersonalTask) => {
    if (await confirm(tr('Hapus task “{0}”? Task ini akan hilang dari laporan.', task.title), { title: tr('Hapus task?'), confirmLabel: tr('Hapus Task') })) action.mutate({ task, kind: 'delete' });
  };
  const exportCsv = async () => {
    try {
      const response = await api.get(`/tasks/export.csv${params ? `?${params}&` : '?'}locale=${locale}`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data); const link = document.createElement('a'); link.href = url; link.download = 'lapor-ya-tasks.csv'; link.click(); URL.revokeObjectURL(url);
    } catch (error) { notify(getErrorMessage(error), true); }
  };
  const tasks = query.data?.data ?? [];
  const scheduled = tasks.filter((task) => task.scheduledStart);
  const unscheduled = tasks.filter((task) => !task.scheduledStart);
  const renderTask = (task: PersonalTask) => {
    const isDue = Boolean(task.reminderMinutes && task.scheduledStart && task.status !== 'DONE' && new Date(task.scheduledStart).getTime() <= now + task.reminderMinutes * 60_000);
    return (
    <li className={`task-row ${task.status === 'DONE' ? 'is-done' : ''} ${isDue ? 'is-due' : ''}`} key={task.id}>
      <div className="task-main">
        <div className="task-title-line"><strong>{task.title}</strong>{isDue && <span className="task-tag task-due-tag">{tr('Perlu diingat')}</span>}<span className={`task-tag task-${task.status.toLowerCase()}`}>{tr(({ TODO: 'Belum dikerjakan', IN_PROGRESS: 'Sedang dikerjakan', DONE: 'Selesai' } as const)[task.status])}</span><span className={`task-tag task-priority-${task.priority.toLowerCase()}`}>{tr(({ LOW: 'Rendah', MEDIUM: 'Sedang', HIGH: 'Tinggi' } as const)[task.priority])}</span></div>
        <div className="task-meta">
          {task.scheduledStart && task.scheduledEnd && <span><CalendarDays size={14} aria-hidden="true" />{scheduleLabel(task.scheduledStart, task.scheduledEnd, locale)}</span>}
          <span><Clock3 size={14} aria-hidden="true" />{duration(taskSeconds(task, now))}{task.timerStartedAt && <span className="task-running"> · {tr('Timer berjalan')}</span>}</span>
          {task.reminderMinutes && <span>{tr('Pengingat {0} menit sebelumnya', task.reminderMinutes)}</span>}
          {task.sourceUrl && <a href={task.sourceUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} aria-hidden="true" />{tr('Sumber')}</a>}
        </div>
      </div>
      <div className="task-actions">
        {task.status !== 'DONE' && (task.timerStartedAt
          ? <button className="button secondary small" disabled={action.isPending} onClick={() => action.mutate({ task, kind: 'pause' })}><Pause size={14} />{tr('Jeda')}</button>
          : <button className="button secondary small" disabled={action.isPending} onClick={() => void startTask(task)}><Play size={14} />{tr('Mulai')}</button>)}
        {task.status === 'DONE'
          ? <button className="button secondary small" disabled={action.isPending} onClick={() => action.mutate({ task, kind: 'reopen' })}><RotateCcw size={14} />{tr('Buka lagi')}</button>
          : <button className="button primary small" disabled={action.isPending} onClick={() => action.mutate({ task, kind: 'complete' })}><Check size={14} />{tr('Selesaikan')}</button>}
        {!task.timerStartedAt && <button className="button secondary small" onClick={() => { const value = window.prompt(tr('Koreksi durasi aktual dalam menit:'), String(Math.round(task.actualDurationSeconds / 60))); if (value !== null && /^\d+(\.\d+)?$/.test(value)) correct.mutate({ task, minutes: Number(value) }); }} aria-label={tr('Koreksi durasi {0}', task.title)}>{tr('Durasi')}</button>}
        <button className="button secondary small" onClick={() => beginEdit(task)}>{tr('Edit')}</button>
        <button className="icon-button task-delete" aria-label={tr('Hapus task {0}', task.title)} disabled={action.isPending} onClick={() => void removeTask(task)}><Trash2 size={15} /></button>
      </div>
    </li>
  );
  };
  return <>
    <PageHeader title={tr('Tasks')} description={tr('Atur pekerjaan pribadi, jadwal, pengingat, dan waktu fokus.')}
      action={<button ref={formTrigger} type="button" className="button primary" aria-expanded={formOpen} aria-controls={formOpen ? 'task-form' : undefined} onClick={() => {
        if (formOpen) { closeForm(); return; }
        setEditing(null);
        form.reset(defaults);
        setFormOpen(true);
        requestAnimationFrame(() => document.getElementById('task-title')?.focus());
      }}><Plus size={16} aria-hidden="true" />{tr('Tambah task')}</button>} />
    <div className="task-summary" aria-label={tr('Ringkasan task')}>
      <span><strong>{query.data?.summary.unfinished ?? '—'}</strong>{tr('Belum selesai')}</span>
      <span><strong>{query.data?.summary.inProgress ?? '—'}</strong>{tr('Sedang dikerjakan')}</span>
      <span><strong>{query.data?.summary.done ?? '—'}</strong>{tr('Selesai')}</span>
      <span className={query.data?.dueCount ? 'task-due-count' : ''}><strong>{query.data?.dueCount ?? '—'}</strong>{tr('Perlu diingat')}</span>
    </div>
    {formOpen && <form className="task-form" id="task-form" aria-labelledby="task-form-heading" onSubmit={form.handleSubmit((value) => save.mutate(value))} noValidate>
      <h2 id="task-form-heading" className="task-form-heading">{editing ? tr('Edit task') : tr('Task baru')}</h2>
      <div className="task-form-grid">
        <Field id="task-title" label={tr('Judul task') + ' *'} error={errors.title?.message}>
          <input id="task-title" required maxLength={160} {...form.register('title')} aria-invalid={!!errors.title} aria-describedby={errors.title ? 'task-title-error' : undefined} />
        </Field>
        <Field id="task-source" label={tr('Sumber (opsional)')} error={errors.source_url?.message}>
          <input id="task-source" type="url" placeholder="https://…" {...form.register('source_url')} aria-invalid={!!errors.source_url} aria-describedby={errors.source_url ? 'task-source-error' : undefined} />
        </Field>
        <label className="field"><span>{tr('Mulai terjadwal')}</span><input type="datetime-local" {...form.register('scheduled_start')} /></label>
        <Field id="task-end" label={tr('Selesai terjadwal')} error={errors.scheduled_end?.message}>
          <input id="task-end" type="datetime-local" {...form.register('scheduled_end')} aria-invalid={!!errors.scheduled_end} aria-describedby={errors.scheduled_end ? 'task-end-error' : undefined} />
        </Field>
        <label className="field"><span>{tr('Pengingat sebelum mulai')}</span><select disabled={!start} {...form.register('reminder_choice')}><option value="">{tr('Tanpa pengingat')}</option><option value="30">30 {tr('menit')}</option><option value="60">60 {tr('menit')}</option><option value="custom">{tr('Kustom')}</option></select></label>
        {form.watch('reminder_choice') === 'custom' && <label className="field"><span>{tr('Menit sebelumnya')}</span><input type="number" min={1} max={525600} {...form.register('reminder_custom')} />{form.formState.errors.reminder_custom && <small className="field-error">{tr(form.formState.errors.reminder_custom.message!)}</small>}</label>}
        <label className="field"><span>{tr('Prioritas')}</span><select {...form.register('priority')}><option value="LOW">{tr('Rendah')}</option><option value="MEDIUM">{tr('Sedang')}</option><option value="HIGH">{tr('Tinggi')}</option></select></label>
      </div>
      <div className="task-form-footer">
        <span>{tr('Jadwal opsional. Waktu ditafsirkan sebagai WIB.')}</span>
        <div className="task-form-actions">
          <button
            className="button secondary"
            type="button"
            disabled={save.isPending}
            onClick={closeForm}
          >
            {tr('Batal')}
          </button>
          <button className="button primary" type="submit" disabled={save.isPending}>
            {save.isPending ? tr('Menyimpan…') : tr('Simpan task')}
          </button>
        </div>
      </div>
    </form>}
    <section className="task-toolbar" aria-label={tr('Filter task')}>
      <div className="task-periods" role="group" aria-label={tr('Rentang tanggal')}>
        {['all', 'today', 'week', 'month', 'custom'].map((value) => <button key={value} className={`button ${period === value ? 'primary' : 'secondary'} small`} aria-pressed={period === value} onClick={() => { setPeriod(value); setPage(1); }}>{tr(({ all: 'Semua', today: 'Hari ini', week: 'Minggu ini', month: 'Bulan ini', custom: 'Rentang' } as const)[value as 'all'|'today'|'week'|'month'|'custom'])}</button>)}
      </div>
      {period === 'custom' && <div className="task-custom-range"><label>{tr('Dari tanggal')}<input type="date" value={custom.from} onChange={(e) => { setCustom({ ...custom, from: e.target.value }); setPage(1); }} /></label><label>{tr('Sampai tanggal')}<input type="date" value={custom.to} onChange={(e) => { setCustom({ ...custom, to: e.target.value }); setPage(1); }} /></label></div>}
      <label className="task-filter"><span>{tr('Status')}</span><select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">{tr('Semua status')}</option><option value="TODO">{tr('Belum dikerjakan')}</option><option value="IN_PROGRESS">{tr('Sedang dikerjakan')}</option><option value="DONE">{tr('Selesai')}</option></select></label>
      <label className="task-filter"><span>{tr('Prioritas')}</span><select value={priority} onChange={(e) => { setPriority(e.target.value); setPage(1); }}><option value="">{tr('Semua prioritas')}</option><option value="LOW">{tr('Rendah')}</option><option value="MEDIUM">{tr('Sedang')}</option><option value="HIGH">{tr('Tinggi')}</option></select></label>
      <button className="button secondary small task-export" onClick={() => void exportCsv()}><Download size={15} />{tr('Unduh CSV')}</button>
    </section>
    {query.isPending ? <Loading label={tr('Memuat task…')} /> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : tasks.length === 0 ? <Empty title={tr('Belum ada task')} description={tr('Ubah filter atau tambahkan task baru untuk mulai mencatat pekerjaan.')} /> : <div className="task-sections">
      {!!scheduled.length && <section><h2>{tr('Terjadwal')} <span>{scheduled.length}</span></h2><ul className="task-list">{scheduled.map(renderTask)}</ul></section>}
      {!!unscheduled.length && <section><h2>{tr('Belum dijadwalkan')} <span>{unscheduled.length}</span></h2><ul className="task-list">{unscheduled.map(renderTask)}</ul></section>}
    </div>}
    {query.data && query.data.totalPages > 1 && <nav className="task-pagination" aria-label={tr('Halaman task')}><span>{tr('Halaman {0} dari {1}', query.data.page, query.data.totalPages)} · {query.data.total} {tr('task')}</span><div><button className="button secondary small" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>{tr('Sebelumnya')}</button><button className="button secondary small" disabled={page >= query.data.totalPages} onClick={() => setPage((current) => current + 1)}>{tr('Berikutnya')}</button></div></nav>}
  </>;
}
