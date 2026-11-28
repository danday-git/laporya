import { tr, useLanguage } from '../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { MessageSquare, History, Save, RotateCw } from 'lucide-react';
import { TicketConversation } from '../components/ticket-conversation';
import { useTicketConversation } from '../lib/ticket-conversation';
import { AttachmentGallery } from '../components/comment-media';
import { read, write, refreshData } from '../lib/service';
import { useSession } from '../lib/session';
import { TicketPreviewLink } from '../components/ticket-preview';
import { MarkUnreadButton, TicketFollowup, TicketParticipants, useTicketRead } from '../components/ticket-followup';
import { getErrorMessage, isApiError } from '../lib/api';
import {
  date,
  fields,
  priorities,
  statuses,
  statusHints,
  transitions,
  type Activity,
  type Category,
  type Ticket,
  type User,
  type TicketNavigationState,
} from '../lib/types';
import {
  useConfirm,
  Badge,
  Empty,
  ErrorState,
  Field,
  Loading,
  notify,
  PageHeader,
  Spinner,
  useUnsaved,
} from '../components/ui';

export function ActivityTimeline({ events }: { events: Activity[] }) {
  useLanguage();
  const value = (field: string | null, v: string | null) =>
    !v
      ? tr("Belum ditugaskan")
      : field === 'status'
        ? (tr(statuses[v as keyof typeof statuses]) ?? v)
        : field === 'priority'
          ? (tr(priorities[v as keyof typeof priorities]) ?? v)
          : v;
  if (!events.length)
    return (
      <Empty
        title={tr("Belum ada aktivitas")}
        description={tr("Perubahan penanganan akan tercatat di sini.")}
      />
    );
  return (
    <ol className="timeline">
      {events.map((e) => (
        <li key={e.id}>
          <span className="timeline-marker" />
          <div>
            <strong>{e.actor?.name ?? 'System'}</strong>
            <p>
              {e.action === 'CREATED' ? (
                tr("Membuat tiket")
              ) : e.action === 'COMMENTED' ? (
                tr("Menambahkan balasan")
              ) : e.action === 'LINKED' || e.action === 'UNLINKED' ? (
                e.action === 'LINKED' ? tr("Menautkan tiket terkait") : tr("Melepas tautan tiket terkait")
              ) : (
                <>
                  {tr(fields[e.fieldName ?? '']) ?? tr("Properti tiket")}:{' '}
                  <span>{e.oldDisplay ?? value(e.fieldName, e.oldValue)}</span> {tr(" menjadi")}{' '}
                  <strong>{e.newDisplay ?? value(e.fieldName, e.newValue)}</strong>
                </>
              )}
            </p>
            <time dateTime={e.createdAt}>{date(e.createdAt, true)}</time>
            {e.ticket && (
              <TicketPreviewLink ticketId={e.ticket.id}>
                {e.ticket.ticketNumber} · {e.ticket.subject}
              </TicketPreviewLink>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
function Properties({
  ticket,
  editable,
  onDirty,
}: {
  ticket: Ticket;
  editable: boolean;
  onDirty: (dirty: boolean) => void;
}) {
  useLanguage();
  const client = useQueryClient();
  const team = useQuery({
    queryKey: ['team'],
    queryFn: ({ signal }) => read<User[]>('/team', signal),
    enabled: editable,
  });
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => read<Category[]>('/categories', signal),
    enabled: editable,
  });
  const defaults = {
    status: ticket.status,
    priority: ticket.priority,
    category_id: ticket.categoryId,
    assignee_id: ticket.assigneeId ?? '',
  };
  const form = useForm({ defaultValues: defaults });
  const confirm = useConfirm();
  const baseline = useRef({ version: ticket.version, values: defaults });
  const [refreshing, setRefreshing] = useState(false);
  const dirty = form.formState.isDirty;
  const propertyAria = (key: keyof typeof defaults) => ({
    'aria-invalid': !!form.formState.errors[key],
    'aria-describedby': form.formState.errors[key]
      ? `edit-${key === 'category_id' ? 'category' : key === 'assignee_id' ? 'assignee' : key}-error`
      : key === 'status'
        ? 'edit-status-hint'
        : undefined,
  });
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);
  useEffect(() => {
    if (!dirty) {
      baseline.current = {
        version: ticket.version,
        values: {
          status: ticket.status,
          priority: ticket.priority,
          category_id: ticket.categoryId,
          assignee_id: ticket.assigneeId ?? '',
        },
      };
      form.reset({
        status: ticket.status,
        priority: ticket.priority,
        category_id: ticket.categoryId,
        assignee_id: ticket.assigneeId ?? '',
      });
    }
  }, [
    ticket.version,
    ticket.status,
    ticket.priority,
    ticket.categoryId,
    ticket.assigneeId,
    dirty,
    form,
  ]);
  const mutation = useMutation({
    mutationFn: (v: typeof defaults) => {
      const payload: Record<string, unknown> = { version: baseline.current.version };
      for (const k of Object.keys(defaults) as (keyof typeof defaults)[])
        if (v[k] !== baseline.current.values[k])
          payload[k] = k === 'assignee_id' ? v[k] || null : v[k];
      return write<Ticket>(`/tickets/${ticket.id}`, payload, 'patch');
    },
    onSuccess: async (t) => {
      client.setQueryData(['tickets', ticket.id], { ...t, isUnread: false });
      form.reset({
        status: t.status,
        priority: t.priority,
        category_id: t.categoryId,
        assignee_id: t.assigneeId ?? '',
      });
      onDirty(false);
      notify(tr("Perubahan tiket berhasil disimpan."));
      await refreshData(client);
    },
    onError: (error) => {
      if (isApiError(error))
        for (const [key, values] of Object.entries(error.response?.data.details ?? {}))
          if (key in defaults) form.setError(key as keyof typeof defaults, { message: values[0] });
    },
  });
  return (
    <aside
      className="card properties"
      id="ticket-properties"
      tabIndex={-1}
      aria-label={tr("Penanganan tiket")}
    >
      <h2>{tr("Detail Tiket")}</h2>
      {editable ? (
        <form
          onSubmit={form.handleSubmit(async (v) => {
            if (
              v.status === 'CLOSED' &&
              ticket.status !== 'CLOSED' &&
              !(await confirm(tr("Tutup tiket ini? Tiket yang ditutup tidak dapat dibuka kembali."), {
                title: tr("Tutup tiket?"),
                confirmLabel: tr("Tutup Tiket"),
              }))
            )
              return;
            mutation.mutate(v);
          })}
        >
          <Field
            id="edit-status"
            label="Status"
            error={tr(form.formState.errors.status?.message)}
            hint={tr(statusHints[form.watch('status')])}
          >
            <select
              id="edit-status"
              disabled={mutation.isPending}
              {...form.register('status')}
              {...propertyAria('status')}
            >
              <option value={ticket.status}>{tr(statuses[ticket.status])}</option>
              {transitions[ticket.status].map((s) => (
                <option key={s} value={s}>
                  {tr(statuses[s])}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id="edit-priority"
            label={tr("Prioritas")}
            error={tr(form.formState.errors.priority?.message)}
          >
            <select
              id="edit-priority"
              disabled={mutation.isPending}
              {...form.register('priority')}
              {...propertyAria('priority')}
            >
              {Object.entries(priorities).map(([v, l]) => (
                <option key={v} value={v}>
                  {tr(l)}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id="edit-assignee"
            label={tr("Petugas")}
            error={tr(form.formState.errors.assignee_id?.message)}
          >
            <select
              id="edit-assignee"
              disabled={team.isPending || team.isError || mutation.isPending}
              {...form.register('assignee_id')}
              {...propertyAria('assignee_id')}
              value={form.watch('assignee_id')}
            >
              <option value="">{tr("Belum ditugaskan")}</option>
              {ticket.assignee && (
                <option value={ticket.assigneeId!}>{ticket.assignee.name}</option>
              )}
              {team.data
                ?.filter((u) => u.id !== ticket.assigneeId)
                .map((u) => (
                  <option value={u.id} key={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field
            id="edit-category"
            label={tr("Kategori")}
            error={tr(form.formState.errors.category_id?.message)}
          >
            <select
              id="edit-category"
              disabled={categories.isPending || categories.isError || mutation.isPending}
              {...form.register('category_id')}
              {...propertyAria('category_id')}
              value={form.watch('category_id')}
            >
              <option value={ticket.categoryId}>{ticket.category.name}</option>
              {categories.data
                ?.filter((c) => c.id !== ticket.categoryId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </Field>
          {(team.isError || categories.isError) && (
            <p className="inline-error" role="alert">
              {tr("Pilihan penanganan belum tersedia.")}{' '}
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  void team.refetch();
                  void categories.refetch();
                }}
              >
                {tr("Coba Lagi")}</button>
            </p>
          )}
          {mutation.isError && (
            <div className="inline-error" role="alert">
              {getErrorMessage(mutation.error)}
              <button
                type="button"
                className="text-button"
                disabled={refreshing}
                onClick={async () => {
                  if (
                    dirty &&
                    !(await confirm(
                      tr("Muat data terbaru? Perubahan properti yang belum tersimpan akan dibatalkan."),
                    ))
                  )
                    return;
                  setRefreshing(true);
                  try {
                    const latest = await read<Ticket>(`/tickets/${ticket.id}`);
                    client.setQueryData(['tickets', ticket.id], latest);
                    form.reset({
                      status: latest.status,
                      priority: latest.priority,
                      category_id: latest.categoryId,
                      assignee_id: latest.assigneeId ?? '',
                    });
                    onDirty(false);
                    mutation.reset();
                    notify(tr("Data terbaru dimuat. Periksa kembali sebelum menyimpan."));
                  } catch (error) {
                    notify(getErrorMessage(error), true);
                  } finally {
                    setRefreshing(false);
                  }
                }}
              >
                {refreshing ? tr("Memuat…") : tr("Muat data terbaru")}
              </button>
            </div>
          )}
          <button
            className="button primary full"
            disabled={!dirty || mutation.isPending || refreshing}
          >
            {mutation.isPending ? <Spinner /> : <Save size={15} aria-hidden="true" />}{' '}
            {mutation.isPending ? tr("Menyimpan…") : tr("Simpan Perubahan")}
          </button>
          {dirty ? (
            <p className="field-hint">{tr("Perubahan belum tersimpan.")}</p>
          ) : mutation.isSuccess ? (
            <p className="saved-feedback" role="status">
              {tr("Perubahan tersimpan.")}</p>
          ) : (
            <p className="field-hint">{tr("Ubah pilihan lalu simpan untuk memperbarui tiket.")}</p>
          )}
        </form>
      ) : (
        <dl className="read-properties">
          <dt>Status</dt>
          <dd>
            <Badge value={ticket.status} />
          </dd>
          <dt>{tr("Prioritas")}</dt>
          <dd>
            <Badge value={ticket.priority} priority />
          </dd>
          <dt>{tr("Petugas")}</dt>
          <dd>{ticket.assignee?.name ?? tr("Belum ditugaskan")}</dd>
          <dt>{tr("Kategori")}</dt>
          <dd>{ticket.category.name}</dd>
        </dl>
      )}
      <dl className="read-properties metadata">
        <dt>{tr("Pelapor")}</dt>
        <dd>{ticket.requester.name}</dd>
        <dt>{tr("Dibuat")}</dt>
        <dd>
          <time dateTime={ticket.createdAt}>{date(ticket.createdAt, true)}</time>
        </dd>
        <dt>{tr("Terakhir diperbarui")}</dt>
        <dd>
          <time dateTime={ticket.updatedAt}>{date(ticket.updatedAt, true)}</time>
        </dd>
      </dl>
    </aside>
  );
}
export function TicketDetailPage() {
  useLanguage();
  const { id = '' } = useParams();
  const location = useLocation();
  const { session } = useSession();
  const [tab, setTab] = useState('conversation');
  const [propertiesDirty, setPropertiesDirty] = useState(false);
  const [commentDirty, setCommentDirty] = useState(false);
  useUnsaved(propertiesDirty || commentDirty);
  const query = useQuery({
    queryKey: ['tickets', id],
    queryFn: ({ signal }) => read<Ticket>(`/tickets/${id}`, signal),
  });
  const comments = useTicketConversation(id, !!query.data);
  const conversationSize = comments.data?.pages.reduce((sum, page) => sum + page.length, 0) ?? 0;
  const events = useQuery({
    queryKey: ['tickets', id, 'activities', query.data?.version],
    queryFn: ({ signal }) => read<Activity[]>(`/tickets/${id}/activities`, signal),
    enabled: !!query.data,
  });
  useTicketRead(query.data, comments.isSuccess && events.isSuccess);
  if (query.isPending) return <Loading label={tr("Memuat detail tiket…")} />;
  if (query.isError)
    return (
      <ErrorState
        error={tr(query.error)}
        retry={() => {
          void query.refetch();
        }}
      />
    );
  const t = query.data;
  const editable = session!.user.role !== 'EMPLOYEE';
  const navigationState = location.state as TicketNavigationState | null;
  const from = navigationState?.from ?? (editable ? '/tickets' : '/my-tickets');
  const backLabel = from.startsWith('/reminders')
    ? tr("Pengingat")
    : /^\/tickets\/[^/?]+/.test(from)
      ? tr("Tiket sebelumnya")
      : from.startsWith('/dashboard')
        ? tr("Ringkasan")
        : from.startsWith('/activity')
          ? tr("Aktivitas")
          : from.startsWith('/chat')
            ? tr("Chat")
            : from.startsWith('/my-tickets')
            ? tr("Tiket Saya")
            : tr("Semua Tiket");
  return (
    <>
      <PageHeader
        title={t.subject}
        breadcrumb={
          <>
            <Link to={from} state={navigationState?.returnState}>
              {backLabel}
            </Link>
            <span>/</span>
            {t.ticketNumber}
          </>
        }
        description={tr("Dilaporkan oleh {0} · {1}", t.requester.name, date(t.createdAt, true))}
        action={
          <div className="detail-header-status">
            <Badge value={t.status} />
            <a href="#ticket-properties" className="button secondary small properties-jump">
              {tr("Penanganan")}</a>
            <MarkUnreadButton ticket={t} from={from} />
            <button
              className="icon-button"
              aria-label={tr("Muat ulang detail")}
              onClick={() => {
                void query.refetch();
              }}
            >
              <RotateCw size={16} aria-hidden="true" />
            </button>
          </div>
        }
      />
      <div className="detail-grid">
        <section className="card conversation-card">
          <div className="ticket-description">
            <span className="section-label">{tr("DESKRIPSI AWAL")}</span>
            <p>{t.description}</p>
            {!!t.attachments?.length && <AttachmentGallery ticketId={id} images={t.attachments} />}
          </div>
          <div
            className="tabs"
            role="tablist"
            aria-label={tr("Informasi tiket")}
            onKeyDown={(e) => {
              if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
                e.preventDefault();
                const next =
                  e.key === 'Home'
                    ? 'conversation'
                    : e.key === 'End'
                      ? 'activity'
                      : tab === 'conversation'
                        ? 'activity'
                        : 'conversation';
                setTab(next);
                document.getElementById(`tab-${next}`)?.focus();
              }
            }}
          >
            <button
              role="tab"
              id="tab-conversation"
              aria-controls="panel-conversation"
              aria-selected={tab === 'conversation'}
              tabIndex={tab === 'conversation' ? 0 : -1}
              onClick={() => setTab('conversation')}
            >
              <MessageSquare size={16} aria-hidden="true" />
              {tr("Percakapan ")}<span>{conversationSize}{comments.hasNextPage ? '+' : ''}</span>
            </button>
            <button
              role="tab"
              id="tab-activity"
              aria-controls="panel-activity"
              aria-selected={tab === 'activity'}
              tabIndex={tab === 'activity' ? 0 : -1}
              onClick={() => setTab('activity')}
            >
              <History size={16} aria-hidden="true" />
              {tr("Aktivitas")}</button>
          </div>
          <div
            hidden={tab !== 'conversation'}
            id="panel-conversation"
            role="tabpanel"
            aria-labelledby="tab-conversation"
          >
            <TicketConversation key={id} ticketId={id} comments={comments} onDirty={setCommentDirty} />
          </div>
          <div
            hidden={tab !== 'activity'}
            id="panel-activity"
            role="tabpanel"
            aria-labelledby="tab-activity"
            className="activity-panel"
          >
            {events.isPending ? (
              <Loading label={tr("Memuat aktivitas…")} />
            ) : events.isError ? (
              <ErrorState
                error={tr(events.error)}
                retry={() => {
                  void events.refetch();
                }}
              />
            ) : (
              <ActivityTimeline events={events.data ?? []} />
            )}
          </div>
        </section>
        <Properties key={id} ticket={t} editable={editable} onDirty={setPropertiesDirty} />
      </div>
      <TicketFollowup key={`followup-${id}`} ticket={t} />
      {session?.user.role === 'ADMIN' && <TicketParticipants key={id} ticketId={id} />}
    </>
  );
}
