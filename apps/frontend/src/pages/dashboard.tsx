import { tr, useLanguage } from '../lib/i18n';
import { useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Circle, Clock3, CheckCircle2, Timer } from 'lucide-react';
import { read } from '../lib/service';
import { date, priorities, type Priority, type Summary } from '../lib/types';
import { getReportLocale } from '../lib/report-locale';
import { Avatar, Empty, ErrorState, Loading, PageHeader } from '../components/ui';
import { TicketTable } from '../components/ticket-table';
import { TicketPreviewLink } from '../components/ticket-preview';
export function DashboardPage() {
  useLanguage();
  const [days, setDays] = useState(7);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['dashboard', 'summary', days],
    queryFn: ({ signal }) => read<Summary>(`/dashboard/summary?days=${days}`, signal),
    placeholderData: keepPreviousData,
    refetchInterval: 30000,
  });
  const [table, setTable] = useState(false);
  const d = query.data ?? client.getQueryData<Summary>(['dashboard', 'summary', 7]);
  if (query.isPending) return <Loading label={tr("Memuat ringkasan workspace…")} />;
  if (!d)
    return (
      <ErrorState
        error={tr(query.error)}
        retry={() => {
          void query.refetch();
        }}
      />
    );
  const hasVolume = d.weeklyVolume.some(({ created, resolved }) => created > 0 || resolved > 0);
  const max = Math.max(4, Math.ceil(Math.max(...d.weeklyVolume.map(({ created, resolved }) => Math.max(created, resolved))) / 4) * 4);
  const slotWidth = 530 / (d.weeklyVolume.length || 1);
  const barWidth = Math.min(20, slotWidth * 0.34);
  const labelEvery = Math.ceil(d.weeklyVolume.length / 7);
  const activePriorities = (['URGENT', 'HIGH', 'MEDIUM', 'LOW'] as const).map((priority) => ({
    priority,
    count: d.activeByPriority?.find((item) => item.priority === priority)?.count ?? 0,
  }));
  const totalActive = activePriorities.reduce((total, { count }) => total + count, 0);
  const cards = [
    {
      label: tr("Tiket Terbuka"),
      value: d.open,
      hint: tr("Menunggu tindak lanjut"),
      icon: Circle,
      color: 'warning',
    },
    {
      label: tr("Sedang Diproses"),
      value: d.inProgress,
      hint: tr("Dalam penanganan support"),
      icon: Clock3,
      color: 'primary',
    },
    {
      label: tr("Selesai Minggu Ini"),
      value: d.resolvedThisWeek,
      hint: tr("Minggu ini · berdasarkan UTC"),
      icon: CheckCircle2,
      color: 'success',
    },
    {
      label: tr("Rata-rata Resolusi"),
      value:
        d.averageResolution === null
          ? tr("Belum ada data")
          : new Intl.NumberFormat(getReportLocale(), {
            style: 'unit', unit: 'hour', unitDisplay: 'long', minimumFractionDigits: 1, maximumFractionDigits: 1,
          }).format(d.averageResolution),
      hint: tr("Tiket berstatus Selesai"),
      icon: Timer,
      color: 'muted',
    },
  ];
  return (
    <>
      <PageHeader
        title={tr("Ringkasan")}
        description={tr("Pantau antrean dan tindak lanjut bantuan di workspace.")}
      />
      <div className="metrics">
        {cards.map((c) => (
          <section key={c.label} className="metric" aria-label={c.label}>
            <div className={`metric-label ${c.color}`}>
              <c.icon size={15} aria-hidden="true" />
              {c.label}
            </div>
            <strong>{c.value}</strong>
            <p>{c.hint}</p>
          </section>
        ))}
      </div>
      <div className="dashboard-content">
        <section className="card chart-card" aria-busy={query.isPlaceholderData}>
          <div className="card-heading">
            <div>
              <h2>{tr("Volume tiket")}</h2>
              <p>{tr("Tiket masuk dan selesai per hari · UTC")}</p>
            </div>
            <div className="chart-actions">
              <select aria-label={tr("Periode volume tiket")} value={days} onChange={(event) => setDays(Number(event.target.value))}>
                {[7, 14, 30].map((value) => <option key={value} value={value}>{tr("{0} hari terakhir", value)}</option>)}
              </select>
              <button className="text-button" aria-pressed={table} onClick={() => setTable(!table)}>
                {table ? tr("Lihat Grafik") : tr("Lihat Data")}
              </button>
            </div>
          </div>
          <div className="chart-legend">
            <span><i className="chart-incoming" aria-hidden="true" />{tr("Tiket masuk")}</span>
            <span><i className="chart-resolved" aria-hidden="true" />{tr("Tiket selesai")}</span>
          </div>
          {query.isPlaceholderData ? <Loading label={tr("Memuat volume tiket…")} /> : query.isError ? (
            <ErrorState error={tr(query.error)} retry={() => { void query.refetch(); }} />
          ) : table ? (
            <table className="volume-table">
              <caption className="sr-only">{tr("Volume tiket")}</caption>
              <thead>
                <tr>
                  <th scope="col">{tr("Tanggal")}</th>
                  <th scope="col">{tr("Tiket masuk")}</th>
                  <th scope="col">{tr("Tiket selesai")}</th>
                </tr>
              </thead>
              <tbody>
                {d.weeklyVolume.map((v) => (
                  <tr key={v.day}>
                    <td>{date(v.day)}</td>
                    <td>{v.created}</td>
                    <td>{v.resolved}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : hasVolume ? (
            <div className="chart-wrap">
              <svg viewBox="0 0 580 230" role="img" aria-labelledby="chart-title chart-desc">
                <title id="chart-title">{tr("Volume tiket")}</title>
                <desc id="chart-desc">
                  {d.weeklyVolume.map((v) => tr("{0}: {1} masuk, {2} selesai", v.day, v.created, v.resolved)).join(', ')}
                </desc>
                {[0, 1, 2, 3, 4].map((i) => (
                  <g key={i}>
                    <line
                      x1="35"
                      x2="565"
                      y1={190 - i * 40}
                      y2={190 - i * 40}
                      className="chart-grid"
                    />
                    <text x="26" y={195 - i * 40} textAnchor="end" className="chart-text">
                      {Math.ceil((max * i) / 4)}
                    </text>
                  </g>
                ))}
                {d.weeklyVolume.map((v, i) => (
                  <g key={v.day}>
                    <rect
                      x={35 + (i + 0.5) * slotWidth - barWidth - 1}
                      y={190 - (v.created / max) * 160}
                      width={barWidth}
                      height={(v.created / max) * 160}
                      rx="3"
                      className="chart-bar chart-incoming"
                    >
                      <title>
                        {v.day}: {v.created} {tr(" tiket")}</title>
                    </rect>
                    <rect
                      x={35 + (i + 0.5) * slotWidth + 1}
                      y={190 - (v.resolved / max) * 160}
                      width={barWidth}
                      height={(v.resolved / max) * 160}
                      rx="3"
                      className="chart-bar chart-resolved"
                    >
                      <title>{tr("{0}: {1} tiket selesai", v.day, v.resolved)}</title>
                    </rect>
                    {i % labelEvery === 0 && (
                      <text x={35 + (i + 0.5) * slotWidth} y="218" textAnchor="middle" className="chart-text">
                        {new Date(v.day).toLocaleDateString(getReportLocale(), {
                          ...(days === 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }),
                          timeZone: 'UTC',
                        })}
                      </text>
                    )}
                  </g>
                ))}
              </svg>
            </div>
          ) : (
            <p className="chart-empty">{tr("Belum ada tiket masuk atau selesai selama periode ini.")}</p>
          )}
        </section>
        <section className="card priority-card" aria-labelledby="dashboard-priority-title">
          <div className="card-heading">
            <div>
              <h2 id="dashboard-priority-title">{tr("Prioritas tiket aktif")}</h2>
              <p>{tr("Mencakup tiket terbuka dan sedang diproses.")}</p>
            </div>
          </div>
          {totalActive > 0 ? (
            <PriorityBreakdown values={activePriorities} total={totalActive} />
          ) : (
            <p className="chart-empty">{tr("Belum ada tiket aktif.")}</p>
          )}
        </section>
        <section className="card recent-card">
          <div className="card-heading">
            <h2>{tr("Tiket Terbaru")}</h2>
            <Link to="/tickets">{tr("Lihat semua tiket")}</Link>
          </div>
          <TicketTable tickets={d.recentTickets} compact />
        </section>
        <section className="card activity-card">
          <div className="card-heading">
            <h2>{tr("Aktivitas Terbaru")}</h2>
            <Link to="/activity">{tr("Lihat semua")}</Link>
          </div>
          {d.activities.length ? (
            <ul className="activity-feed">
              {d.activities.slice(0, 4).map((e) => (
                <li key={e.id}>
                  <Avatar name={e.actor?.name ?? 'System'} />
                  <div>
                    <p>
                      <strong>{e.actor?.name ?? 'System'}</strong>{' '}
                      {e.action === 'CREATED'
                        ? tr("membuat tiket")
                        : e.action === 'COMMENTED'
                          ? tr("memberi balasan")
                          : tr("memperbarui tiket")}
                    </p>
                    {e.ticket && (
                      <TicketPreviewLink ticketId={e.ticket.id}>
                        {e.ticket.ticketNumber}
                      </TicketPreviewLink>
                    )}
                    <time dateTime={e.createdAt}>{date(e.createdAt, true)}</time>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title={tr("Belum ada aktivitas")}
              description={tr("Aktivitas penanganan akan muncul di sini.")}
            />
          )}
        </section>
      </div>
    </>
  );
}


function PriorityBreakdown({ values, total }: { values: { priority: Priority; count: number }[]; total: number }) {
  return (
    <div className="priority-breakdown">
      <div className="priority-ring" aria-hidden="true">
        <svg viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="48" className="priority-ring-track" />
          {values.map(({ priority, count }, index) => {
            if (!count) return null;
            const previous = values.slice(0, index).reduce((sum, value) => sum + value.count, 0);
            return <circle key={priority} cx="60" cy="60" r="48" pathLength="100"
              data-priority={priority} strokeDasharray={`${count / total * 100} 100`}
              strokeDashoffset={-previous / total * 100} />;
          })}
        </svg>
        <span><strong>{total}</strong>{tr("Tiket aktif")}</span>
      </div>
      <ul className="priority-legend" aria-label={tr("{0} tiket aktif menurut prioritas", total)}>
        {values.map(({ priority, count }) => (
          <li key={priority}><i data-priority={priority} aria-hidden="true" />{tr(priorities[priority])}<strong>{count}</strong></li>
        ))}
      </ul>
    </div>
  );
}
