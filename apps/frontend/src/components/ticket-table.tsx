import { tr, useLanguage } from '../lib/i18n';
import { useLocation } from 'react-router-dom';
import type { Ticket, TicketNavigationState } from '../lib/types';
import { date } from '../lib/types';
import { Avatar, Badge, Empty } from './ui';
import { TicketPreviewLink } from './ticket-preview';
export function TicketTable({
  tickets,
  own = false,
  compact = false,
}: {
  tickets: Ticket[];
  own?: boolean;
  compact?: boolean;
}) {
  useLanguage();
  const location = useLocation();
  const created = (location.state as TicketNavigationState | null)?.createdTicket;
  if (!tickets.length)
    return (
      <Empty
        title={tr("Tidak ada tiket yang sesuai")}
        description={tr("Coba kata pencarian atau filter lainnya.")}
      />
    );
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={tr("Tabel tiket")}>
      <table className={`ticket-table ${compact ? 'compact' : ''}`} role="table">
        <caption className="sr-only">
          {own
            ? tr("Tiket milik dan yang dibagikan kepada Anda")
            : compact
              ? tr("Tiket terbaru di workspace")
              : tr("Daftar tiket sesuai pencarian dan filter")}
        </caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">{tr("Nomor")}</th>
            <th scope="col" role="columnheader">{tr("Judul")}</th>
            {!own && <th scope="col" role="columnheader">{tr("Pelapor")}</th>}
            <th scope="col" role="columnheader">{tr("Kategori")}</th>
            <th scope="col" role="columnheader">{tr("Prioritas")}</th>
            <th scope="col" role="columnheader">Status</th>
            {!compact && <th scope="col" role="columnheader">{tr("Petugas")}</th>}
            <th scope="col" role="columnheader">{tr("Diperbarui")}</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {tickets.map((t) => (
            <tr
              role="row"
              key={t.id}
              className={[
                created?.id === t.id ? 'ticket-new-row' : '',
                t.isUnread ? 'ticket-unread-row' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <td role="cell">
                <TicketPreviewLink className="ticket-number" ticketId={t.id}>
                  {t.ticketNumber}
                </TicketPreviewLink>
              </td>
              <td role="cell" className="subject-cell">
                <TicketPreviewLink ticketId={t.id}>{t.subject}</TicketPreviewLink>
                {t.isUnread && (
                  <span className="ticket-unread-label">
                    <span aria-hidden="true" />
                    {tr("Belum dibaca")}</span>
                )}
              </td>
              {!own && (
                <td role="cell">
                  <span className="ticket-cell-label" aria-hidden="true">{tr("Pelapor")}</span>
                  <span className="table-person">
                    <Avatar name={t.requester.name} />
                    {t.requester.name}
                  </span>
                </td>
              )}
              <td role="cell">
                <span className="ticket-cell-label" aria-hidden="true">{tr("Kategori")}</span>
                {t.category.name}
              </td>
              <td role="cell">
                <span className="ticket-cell-label" aria-hidden="true">{tr("Prioritas")}</span>
                <Badge value={t.priority} priority />
              </td>
              <td role="cell">
                <span className="ticket-cell-label" aria-hidden="true">Status</span>
                <Badge value={t.status} />
              </td>
              {!compact && (
                <td role="cell">
                  <span className="ticket-cell-label" aria-hidden="true">{tr("Petugas")}</span>
                  {t.assignee?.name ?? <span className="muted">{tr("Belum ditugaskan")}</span>}
                </td>
              )}
              <td role="cell" className="ticket-cell-updated">
                <span className="ticket-cell-label" aria-hidden="true">{tr("Diperbarui")}</span>
                <time dateTime={t.updatedAt} title={date(t.updatedAt, true)}>
                  {date(t.updatedAt)}
                </time>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
