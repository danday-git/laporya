import { tr, useLanguage } from '../lib/i18n';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { read } from '../lib/service';
import { date, statusHints, type Ticket, type TicketNavigationState } from '../lib/types';
import { Badge, ErrorState, Loading, Modal, SuccessNotice } from './ui';
import { AttachmentGallery } from './comment-media';

export function TicketPreviewLink({
  ticketId,
  children,
  className,
}: {
  ticketId: string;
  children: ReactNode;
  className?: string;
}) {
  useLanguage();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  params.set('preview', ticketId);
  const preview = ['/tickets', '/my-tickets', '/dashboard', '/activity'].includes(
    location.pathname,
  );
  return (
    <Link
      className={className}
      to={preview ? `${location.pathname}?${params}` : `/tickets/${ticketId}`}
      state={location.state}
      aria-haspopup={preview ? 'dialog' : undefined}
      title={preview ? tr("Lihat preview tiket") : undefined}
    >
      {children}
    </Link>
  );
}

export function TicketPreview() {
  useLanguage();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const id = params.get('preview') ?? '';
  const state = location.state as TicketNavigationState | null;
  const created = state?.createdTicket?.id === id;
  const query = useQuery({
    queryKey: ['tickets', id],
    queryFn: ({ signal }) => read<Ticket>(`/tickets/${id}`, signal),
    enabled: !!id,
  });
  const listParams = new URLSearchParams(params);
  listParams.delete('preview');
  const from = location.pathname + (listParams.size ? `?${listParams}` : '');
  const close = () => setParams(listParams, { replace: true, state: location.state });
  if (!id) return null;
  const ticket = query.data;
  return (
    <Modal
      title={created ? tr("Tiket berhasil dibuat") : tr("Preview Tiket")}
      className="ticket-preview"
      footer={
        <div className="preview-actions">
          <button type="button" className="button secondary" onClick={close}>
            {created ? tr("Kembali ke Daftar") : tr("Tutup Preview")}
          </button>
          {ticket && !query.isError && (
            <Link className="button primary" to={`/tickets/${id}`} state={{ from }}>
              {tr("Buka Detail Tiket")}</Link>
          )}
        </div>
      }
      onClose={close}
    >
      <div className="preview-body">
        {created && (
          <SuccessNotice title={tr(`${state!.createdTicket!.ticketNumber} sudah tersimpan`)}>
            {tr("Pantau perkembangan dan kirim informasi tambahan melalui detail tiket.")}</SuccessNotice>
        )}
        {query.isPending ? (
          <Loading label={tr("Memuat preview tiket…")} />
        ) : query.isError ? (
          <ErrorState
            error={tr(query.error)}
            retry={() => {
              void query.refetch();
            }}
          />
        ) : ticket ? (
          <>
            <div className="preview-heading">
              <span className="ticket-number">{ticket.ticketNumber}</span>
              <h3>{ticket.subject}</h3>
              <div className="preview-badges">
                {ticket.isUnread && (
                  <span className="ticket-unread-label">
                    <span aria-hidden="true" />
                    {tr("Belum dibaca")}</span>
                )}
                <Badge value={ticket.status} />
                <Badge value={ticket.priority} priority />
              </div>
              <p className="field-hint">{tr(statusHints[ticket.status])}</p>
            </div>
            <dl className="preview-metadata">
              <div>
                <dt>{tr("Kategori")}</dt>
                <dd>{ticket.category.name}</dd>
              </div>
              <div>
                <dt>{tr("Pelapor")}</dt>
                <dd>{ticket.requester.name}</dd>
              </div>
              <div>
                <dt>{tr("Petugas")}</dt>
                <dd>{ticket.assignee?.name ?? tr("Belum ditugaskan")}</dd>
              </div>
              <div>
                <dt>{tr("Dibuat")}</dt>
                <dd>
                  <time dateTime={ticket.createdAt}>{date(ticket.createdAt, true)}</time>
                </dd>
              </div>
            </dl>
            <section className="preview-description" aria-label={tr("Deskripsi kendala")}>
              <h3>{tr("Deskripsi kendala")}</h3>
              <p>{ticket.description}</p>
              {!!ticket.attachments?.length && <AttachmentGallery ticketId={id} images={ticket.attachments} />}
            </section>
            <p className="preview-help">
              {tr("Percakapan, riwayat aktivitas, dan penanganan tersedia di detail tiket.")}</p>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
