import { tr, useLanguage } from '../lib/i18n';
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Check, Circle, GripVertical, ArrowUpRight } from 'lucide-react';
import { getErrorMessage } from '../lib/api';
import { read, refreshData, write } from '../lib/service';
import {
  date,
  statuses,
  statusHints,
  transitions,
  type Activity,
  type Status,
  type Ticket,
} from '../lib/types';
import {
  ticketInterval,
  timelinePosition,
  timelineRange,
  ticketStatusHistory,
  workflowStages,
} from '../lib/ticket-view-model';
import { Badge, ErrorState, Loading, notify, Spinner, useConfirm } from './ui';
import { TicketPreviewLink } from './ticket-preview';

export function UnreadLabel({ ticket }: { ticket: Ticket }) {
  useLanguage();
  return ticket.isUnread ? (
    <span className="ticket-unread-label">
      <span aria-hidden="true" />
      {tr("Belum dibaca")}</span>
  ) : null;
}

function useMoveTicket(disabled: boolean) {
  const client = useQueryClient();
  const confirm = useConfirm();
  const busy = useRef(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: ({ ticket, status }: { ticket: Ticket; status: Status }) =>
      write<Ticket>(`/tickets/${ticket.id}`, { status, version: ticket.version }, 'patch'),
    onSuccess: async (ticket) => {
      notify(tr("{0} dipindahkan ke {1}.", ticket.ticketNumber, tr(statuses[ticket.status])));
      await refreshData(client);
    },
    onError: async (error) => {
      notify(getErrorMessage(error), true);
      await client.invalidateQueries({ queryKey: ['tickets'] });
    },
  });
  const move = async (ticket: Ticket, status: Status) => {
    if (disabled || busy.current || !transitions[ticket.status].includes(status)) return;
    busy.current = true;
    setPendingId(ticket.id);
    try {
      if (
        status === 'CLOSED' &&
        !(await confirm(
          tr("Tutup {0}? Tiket yang ditutup tidak dapat dibuka kembali.", ticket.ticketNumber),
          { title: tr("Tutup tiket?"), confirmLabel: tr("Tutup Tiket") },
        ))
      )
        return;
      await mutation.mutateAsync({ ticket, status });
    } catch {
      // Mutation callbacks keep the card and show the API's actionable error.
    } finally {
      busy.current = false;
      setPendingId(null);
    }
  };
  return { move, pendingId, disabled: disabled || !!pendingId };
}

function StatusControl({
  ticket,
  move,
  disabled,
  pending,
}: {
  ticket: Ticket;
  move: (ticket: Ticket, status: Status) => Promise<void>;
  disabled: boolean;
  pending: boolean;
}) {
  useLanguage();
  if (!transitions[ticket.status].length) return null;
  return (
    <div className="ticket-status-control">
      <label>
        <span>Status</span>
        <select
          aria-label={tr("Ubah status {0}", ticket.ticketNumber)}
          value={ticket.status}
          disabled={disabled}
          onChange={(event) => void move(ticket, event.target.value as Status)}
        >
          <option value={ticket.status}>{tr(statuses[ticket.status])}</option>
          {transitions[ticket.status].map((status) => (
            <option key={status} value={status}>
              {tr(statuses[status])}
            </option>
          ))}
        </select>
      </label>
      {pending && (
        <span role="status">
          <Spinner /> {tr(" Menyimpan…")}</span>
      )}
    </div>
  );
}

export function KanbanTickets({ tickets, disabled }: { tickets: Ticket[]; disabled: boolean }) {
  useLanguage();
  const moving = useMoveTicket(disabled);
  const [dragging, setDragging] = useState<string | null>(null);
  const dragged = tickets.find((ticket) => ticket.id === dragging);
  return (
    <div className="ticket-kanban" role="region" aria-label={tr("Papan Kanban tiket")} tabIndex={0}>
      {workflowStages.map((status) => {
        const group = tickets.filter((ticket) => ticket.status === status);
        const allowed =
          !!dragged && !moving.disabled && transitions[dragged.status].includes(status);
        return (
          <section
            key={status}
            className={`kanban-column ${allowed ? 'kanban-drop-allowed' : ''}`}
            aria-label={tr("Kolom {0}", tr(statuses[status]))}
            onDragOver={(event) => {
              if (allowed) {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
              }
            }}
            onDrop={(event) => {
              event.preventDefault();
              const ticket = tickets.find(
                (item) => item.id === event.dataTransfer.getData('application/x-lapor-ticket'),
              );
              setDragging(null);
              if (ticket) void moving.move(ticket, status);
            }}
          >
            <header>
              <Badge value={status} />
              <span className="kanban-count" aria-label={tr("{0} tiket pada halaman ini", group.length)}>
                {group.length}
              </span>
            </header>
            <div className="kanban-cards">
              {group.map((ticket) => (
                <article
                  key={ticket.id}
                  className={`kanban-ticket ${ticket.isUnread ? 'kanban-ticket-unread' : ''}`}
                  draggable={!moving.disabled && transitions[ticket.status].length > 0}
                  onDragStart={(event) => {
                    if (moving.disabled || !transitions[ticket.status].length) {
                      event.preventDefault();
                      return;
                    }
                    event.dataTransfer.setData('application/x-lapor-ticket', ticket.id);
                    event.dataTransfer.effectAllowed = 'move';
                    setDragging(ticket.id);
                  }}
                  onDragEnd={() => setDragging(null)}
                >
                  <div className="kanban-ticket-top">
                    <TicketPreviewLink className="ticket-number" ticketId={ticket.id}>
                      {ticket.ticketNumber}
                    </TicketPreviewLink>
                    {!!transitions[ticket.status].length && (
                      <GripVertical size={15} aria-hidden="true" />
                    )}
                  </div>
                  <h3>
                    <TicketPreviewLink ticketId={ticket.id}>{ticket.subject}</TicketPreviewLink>
                  </h3>
                  <UnreadLabel ticket={ticket} />
                  <div className="kanban-ticket-tags">
                    <Badge value={ticket.priority} priority />
                    <span>{ticket.category.name}</span>
                  </div>
                  <dl>
                    <div>
                      <dt>{tr("Pelapor")}</dt>
                      <dd>{ticket.requester.name}</dd>
                    </div>
                    <div>
                      <dt>{tr("Petugas")}</dt>
                      <dd>{ticket.assignee?.name ?? tr("Belum ditugaskan")}</dd>
                    </div>
                  </dl>
                  <time dateTime={ticket.updatedAt}>{tr("Diperbarui ")}{date(ticket.updatedAt)}</time>
                  <StatusControl
                    ticket={ticket}
                    move={moving.move}
                    disabled={moving.disabled}
                    pending={moving.pendingId === ticket.id}
                  />
                </article>
              ))}
              {!group.length && <p className="kanban-empty">{tr("Tidak ada tiket pada halaman ini.")}</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function TimelineTickets({ tickets }: { tickets: Ticket[] }) {
  useLanguage();
  const now = Date.now();
  const range = timelineRange(tickets, now);
  const span = range.end - range.start;
  const ticks = Array.from({ length: 5 }, (_, index) => range.start + (span * index) / 4);
  return (
    <div
      className="ticket-timeline-scroll"
      tabIndex={0}
      role="region"
      aria-label={tr("Timeline penanganan tiket")}
    >
      <div className="ticket-timeline">
        <div className="timeline-header">
          <span>{tr("Tiket / status")}</span>
          <div className="timeline-axis">
            {ticks.map((value, index) => (
              <time key={index} dateTime={new Date(value).toISOString()}>
                {new Intl.DateTimeFormat('id-ID', {
                  month: 'short',
                  day: 'numeric',
                  ...(span < 172_800_000 ? { hour: '2-digit', minute: '2-digit' } : {}),
                }).format(value)}
              </time>
            ))}
          </div>
        </div>
        {tickets.map((ticket) => {
          const interval = ticketInterval(ticket, now);
          const position = timelinePosition(interval, range);
          const end = interval.ongoing
            ? tr("masih berjalan")
            : interval.recordedEnd
              ? date(new Date(interval.end).toISOString(), true)
              : tr("waktu selesai belum tercatat");
          return (
            <div className="timeline-row" key={ticket.id}>
              <div className="timeline-ticket-label">
                <TicketPreviewLink className="ticket-number" ticketId={ticket.id}>
                  {ticket.ticketNumber}
                </TicketPreviewLink>
                <TicketPreviewLink ticketId={ticket.id}>{ticket.subject}</TicketPreviewLink>
                <div>
                  <Badge value={ticket.status} />
                  <UnreadLabel ticket={ticket} />
                </div>
              </div>
              <div className="timeline-track">
                <TicketPreviewLink
                  className={`timeline-bar ${interval.ongoing ? 'timeline-bar-ongoing' : ''}`}
                  ticketId={ticket.id}
                >
                  <span className="sr-only">
                    {ticket.ticketNumber}: {date(ticket.createdAt, true)} {tr(" sampai ")}{end}{tr(". Lihat preview.")}</span>
                </TicketPreviewLink>
                <span
                  className="timeline-bar-shape"
                  style={{ left: `${position.left}%`, width: `${position.width}%` }}
                  aria-hidden="true"
                />
                <span className="timeline-time-label">
                  <time dateTime={ticket.createdAt}>{date(ticket.createdAt)}</time> →{' '}
                  {interval.ongoing
                    ? tr("Hari ini")
                    : interval.recordedEnd
                      ? date(new Date(interval.end).toISOString())
                      : tr("Belum tercatat")}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function StepperTickets({ tickets, disabled }: { tickets: Ticket[]; disabled: boolean }) {
  useLanguage();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const selected = tickets.find((ticket) => ticket.id === params.get('selected')) ?? tickets[0];
  const moving = useMoveTicket(disabled);
  const detail = useQuery({
    queryKey: ['tickets', selected.id],
    queryFn: ({ signal }) => read<Ticket>(`/tickets/${selected.id}`, signal),
    refetchInterval: 30_000,
  });
  const activity = useQuery({
    queryKey: ['activities', selected.id],
    queryFn: ({ signal }) => read<Activity[]>(`/tickets/${selected.id}/activities`, signal),
    refetchInterval: 30_000,
  });
  const ticket = detail.data ?? selected;
  const history = ticketStatusHistory(ticket, activity.data ?? []);
  const currentStage = workflowStages.indexOf(ticket.status);
  const fromParams = new URLSearchParams(params);
  fromParams.delete('preview');
  const from = location.pathname + '?' + fromParams.toString();
  return (
    <div className="ticket-stepper-layout">
      <section className="stepper-ticket-list" aria-label={tr("Pilih tiket untuk melihat alur")}>
        {tickets.map((item) => (
          <button
            key={item.id}
            className={`stepper-ticket-choice ${item.id === selected.id ? 'selected' : ''}`}
            aria-pressed={item.id === selected.id}
            onClick={() => {
              const next = new URLSearchParams(params);
              next.set('selected', item.id);
              setParams(next, { replace: true });
            }}
          >
            <span className="ticket-number">{item.ticketNumber}</span>
            <strong>{item.subject}</strong>
            <Badge value={item.status} />
            <UnreadLabel ticket={item} />
          </button>
        ))}
      </section>
      <section
        className="stepper-ticket-detail"
        aria-label={tr("Alur tiket terpilih")}
        aria-busy={detail.isFetching || activity.isFetching}
      >
        {detail.isPending ? (
          <Loading label={tr("Memuat alur tiket…")} />
        ) : detail.isError ? (
          <ErrorState error={tr(detail.error)} retry={() => void detail.refetch()} />
        ) : (
          <>
            <div className="stepper-detail-heading">
              <div>
                <TicketPreviewLink className="ticket-number" ticketId={ticket.id}>
                  {ticket.ticketNumber}
                </TicketPreviewLink>
                <h2>{ticket.subject}</h2>
                <UnreadLabel ticket={ticket} />
              </div>
              <Badge value={ticket.status} />
            </div>
            <p className="muted">{tr(statusHints[ticket.status])}</p>
            <ol className="workflow-stepper" aria-label={tr("Tahapan penanganan")}>
              {workflowStages.map((status, index) => (
                <li
                  key={status}
                  className={
                    index === currentStage ? 'current' : index < currentStage ? 'passed' : ''
                  }
                  aria-current={index === currentStage ? 'step' : undefined}
                >
                  {index < currentStage ? (
                    <Check size={16} aria-hidden="true" />
                  ) : (
                    <Circle size={16} aria-hidden="true" />
                  )}
                  <span>{tr(statuses[status])}</span>
                  {index === currentStage && <small>{tr("Saat ini")}</small>}
                </li>
              ))}
            </ol>
            <dl className="stepper-ticket-properties">
              <div>
                <dt>{tr("Pelapor")}</dt>
                <dd>{ticket.requester.name}</dd>
              </div>
              <div>
                <dt>{tr("Petugas")}</dt>
                <dd>{ticket.assignee?.name ?? tr("Belum ditugaskan")}</dd>
              </div>
              <div>
                <dt>{tr("Kategori")}</dt>
                <dd>{ticket.category.name}</dd>
              </div>
              <div>
                <dt>{tr("Prioritas")}</dt>
                <dd>
                  <Badge value={ticket.priority} priority />
                </dd>
              </div>
            </dl>
            <p className="stepper-description">{ticket.description}</p>
            <div className="stepper-ticket-actions">
              <StatusControl
                ticket={ticket}
                move={moving.move}
                disabled={moving.disabled || detail.isFetching || detail.isError}
                pending={moving.pendingId === ticket.id}
              />
              <Link className="button primary small" to={`/tickets/${ticket.id}`} state={{ from }}>
                {tr("Buka Detail ")}<ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </div>
            <h3>{tr("Riwayat alur")}</h3>
            {activity.isPending ? (
              <Loading label={tr("Memuat riwayat status…")} />
            ) : activity.isError ? (
              <ErrorState error={tr(activity.error)} retry={() => void activity.refetch()} />
            ) : (
              <ol className="workflow-history">
                {history.map((event, index) => (
                  <li key={`${event.at}-${index}`}>
                    <span className="workflow-history-dot" aria-hidden="true" />
                    <div>
                      <strong>{tr(event.label)}</strong>
                      <Badge value={event.status} />
                      <p>
                        {event.actor} · <time dateTime={event.at}>{date(event.at, true)}</time>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <p className="field-hint">
              {tr("Tahapan menunjukkan posisi saat ini. Riwayat mencatat perubahan sebenarnya; buka detail untuk membaca percakapan lengkap.")}</p>
          </>
        )}
      </section>
    </div>
  );
}
