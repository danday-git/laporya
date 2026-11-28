import { tr, useLanguage } from '../lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Download, Settings2 } from 'lucide-react';
import { read } from '../lib/service';
import { priorities, statuses, type WeeklyReport } from '../lib/types';
import { Empty, ErrorState, Loading, PageHeader } from '../components/ui';

function defaultRange() {
  const to = new Date(Date.now() + 7 * 3600000);
  const from = new Date(to);
  from.setUTCDate(from.getUTCDate() - 83);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

const formatDate = (value: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${value.slice(0, 10)}T00:00:00.000Z`),
  );
const formatWeek = (value: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${value.slice(0, 10)}T00:00:00.000Z`),
  );
const hours = (value: number | null, locale: string) =>
  value === null
    ? '—'
    : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)} ${locale === 'en-US' ? 'hrs' : tr("jam")}`;
const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

export function ReportsPage() {
  const locale = useLanguage();
  const [params, setParams] = useSearchParams();
  const initialRange = useMemo(defaultRange, []);
  const from = params.get('from') ?? initialRange.from;
  const to = params.get('to') ?? initialRange.to;
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const english = locale === 'en-US';
  useEffect(() => {
    setDraftFrom(from);
    setDraftTo(to);
  }, [from, to]);
  const query = useQuery({
    queryKey: ['reports', 'weekly', from, to],
    queryFn: ({ signal }) =>
      read<WeeklyReport>(`/reports/weekly?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, signal),
  });
  const applyRange = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draftFrom || !draftTo || draftFrom > draftTo) return;
    setParams({ from: draftFrom, to: draftTo }, { replace: true });
  };
  const exportCsv = () => {
    if (!query.data) return;
    const { from, to, created, resolved, averageResolutionHours, weekly, statusCounts, sla, targets } = query.data;
    const weeklyHeaders = english
      ? ['Week starting', 'Tickets created', 'Tickets solved']
      : [tr("Minggu mulai"), tr("Tiket dibuat"), tr("Tiket selesai")];
    const rows: (string | number)[][] = [
      [tr("Laporan Tiket"), tr("Nilai")],
      [tr("Dari tanggal"), from],
      [tr("Sampai tanggal"), to],
      [tr("Zona waktu"), 'Asia/Jakarta (WIB)'],
      [tr("Tiket dibuat"), created],
      [tr("Tiket selesai"), resolved],
      [tr("Rata-rata penyelesaian (jam)"), averageResolutionHours?.toFixed(2) ?? ''],
      [tr("Dasar perhitungan"), tr("Setiap tiket dihitung satu kali, saat pertama selesai.")],
      [],
      weeklyHeaders,
      ...weekly.map((row) => [row.week, row.created, row.resolved]),
      [],
      [tr("Status saat ini untuk tiket yang dibuat pada periode ini"), tr("Jumlah")],
      ...statusCounts.map(({ status, count }) => [tr(statuses[status]), count]),
      [],
      [tr("Pengukuran SLA"), sla.enabled ? tr("Aktif") : tr("Nonaktif")],
    ];
    if (sla.response && sla.resolution) {
      const { response, resolution } = sla;
      rows.push(
        [tr("Metrik SLA"), tr("Respons pertama"), tr("Penyelesaian")],
        [tr("Jumlah yang dilacak"), response.tracked, resolution.resolved],
        [tr("Sudah direspons"), response.responded, ''],
        [tr("Sesuai target"), response.withinTarget, resolution.withinTarget],
        [tr("Melewati target"), response.breached, resolution.breached],
        [tr("Belum direspons dan melewati target"), response.overdue, ''],
        [tr("Masih dalam target"), response.waiting, ''],
        [tr("Belum dapat dinilai"), response.unknown, ''],
        [tr("Dasar persentase"), response.responded + response.overdue, resolution.resolved],
        [tr("Pencapaian (%)"), response.attainmentPercent ?? '', resolution.attainmentPercent ?? ''],
        [],
        [tr("Prioritas"), tr("Target respons (jam)"), tr("Target penyelesaian (jam)")],
        ...targets.map((target) => [tr(priorities[target.priority]), target.firstResponseHours, target.resolutionHours]),
      );
    }
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const file = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(file);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `lapor-ya-weekly-report-${from}-${to}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  const data = query.data;
  const maxVolume = Math.max(1, ...(data?.weekly.flatMap((row) => [row.created, row.resolved]) ?? [1]));

  return (
    <>
      <PageHeader
        title={tr("Laporan Tiket")}
        description={tr("Ringkasan tiket masuk, penyelesaian mingguan, dan pencapaian target SLA.")}
        action={
          <button className="button secondary" type="button" onClick={exportCsv} disabled={!data}>
            <Download size={16} aria-hidden="true" />
            {tr("Unduh CSV")}</button>
        }
      />
      <section className="card report-filter-card">
        <form className="report-filter-form" onSubmit={applyRange}>
          <label>
            <span>{tr("Dari tanggal")}</span>
            <input type="date" value={draftFrom} max={draftTo || undefined} required onChange={(event) => setDraftFrom(event.target.value)} />
          </label>
          <label>
            <span>{tr("Sampai tanggal")}</span>
            <input type="date" value={draftTo} min={draftFrom || undefined} required onChange={(event) => setDraftTo(event.target.value)} />
          </label>
          <button className="button primary" type="submit" disabled={!draftFrom || !draftTo || draftFrom > draftTo}>
            {tr("Tampilkan laporan")}</button>
        </form>
        <p>{tr("Periode menggunakan tanggal WIB (Asia/Jakarta). Laporan dapat diunduh sebagai CSV untuk diolah atau dibagikan saat presentasi.")}</p>
      </section>

      {query.isPending ? (
        <section className="card report-state"><Loading label={tr("Menghitung laporan tiket…")} /></section>
      ) : query.isError ? (
        <section className="card report-state"><ErrorState error={tr(query.error)} retry={() => { void query.refetch(); }} /></section>
      ) : data ? (
        <>
          <div className="metrics card report-metrics">
            <section className="metric" aria-label={tr("Tiket dibuat")}>
              <div className="metric-label primary"><BarChart3 size={15} aria-hidden="true" /> {tr(" Tiket dibuat")}</div>
              <strong>{data.created}</strong>
              <p>{formatDate(data.from, locale)} – {formatDate(data.to, locale)}</p>
            </section>
            <section className="metric" aria-label={tr("Tiket selesai")}>
              <div className="metric-label success">{tr("Tiket selesai")}</div>
              <strong>{data.resolved}</strong>
              <p>{tr("Setiap tiket dihitung satu kali, saat pertama selesai.")}</p>
            </section>
            <section className="metric" aria-label={tr("Rata-rata waktu penyelesaian")}>
              <div className="metric-label muted">{tr("Rata-rata penyelesaian")}</div>
              <strong>{hours(data.averageResolutionHours, locale)}</strong>
              <p>{tr("Dihitung dari tiket yang selesai pada periode")}</p>
            </section>
            <section className="metric" aria-label={tr("Target SLA")}>
              <div className="metric-label warning">{tr("Pengukuran SLA")}</div>
              <strong>{data.sla.enabled ? tr("Aktif") : tr("Nonaktif")}</strong>
              <p>{data.sla.enabled ? tr("Pencapaian dihitung dari target prioritas") : tr("Belum digunakan untuk periode ini")}</p>
            </section>
          </div>

          <section className="card report-section">
            <div className="card-heading">
              <div><h2>{tr("Penyelesaian per minggu")}</h2><p>{tr("Jumlah tiket dibuat dan selesai pada setiap minggu.")}</p></div>
              <span className="report-period">{data.weekly.length} {tr(" minggu")}</span>
            </div>
            {data.weekly.length ? (
              <>
                <div className="report-chart" tabIndex={0} role="img" aria-label={tr("Grafik tiket dibuat dan selesai per minggu")}>
                  {data.weekly.map((row) => (
                    <div className="report-week-column" key={row.week} aria-label={tr("{0}: {1} tiket dibuat, {2} selesai", formatDate(row.week, locale), row.created, row.resolved)}>
                      <div className="report-bars">
                        <span className="report-bar-created" style={{ height: `${Math.max(2, (row.created / maxVolume) * 100)}%` }} />
                        <span className="report-bar-resolved" style={{ height: `${Math.max(2, (row.resolved / maxVolume) * 100)}%` }} />
                      </div>
                      <span>{formatWeek(row.week, locale)}</span>
                    </div>
                  ))}
                </div>
                <div className="report-legend"><span><i className="report-bar-created" /> {tr(" Tiket dibuat")}</span><span><i className="report-bar-resolved" /> {tr(" Tiket selesai")}</span></div>
                <div className="table-wrap">
                  <table className="volume-table report-table">
                    <caption className="sr-only">{tr("Jumlah tiket dibuat dan selesai per minggu")}</caption>
                    <thead><tr><th scope="col">{tr("Minggu")}</th><th scope="col">{tr("Dibuat")}</th><th scope="col">{tr("Selesai")}</th></tr></thead>
                    <tbody>{data.weekly.map((row) => <tr key={row.week}><td>{formatDate(row.week, locale)}</td><td>{row.created}</td><td>{row.resolved}</td></tr>)}</tbody>
                  </table>
                </div>
              </>
            ) : <Empty title={tr("Belum ada data")} description={tr("Tidak ada minggu dalam rentang laporan ini.")} />}
          </section>

          <div className="report-lower-grid">
            <section className="card report-section">
              <div className="card-heading"><div><h2>{tr("Status tiket")}</h2><p>{tr("Status saat ini untuk tiket yang dibuat pada periode ini")}</p></div></div>
              <div className="report-status-list">
                {data.statusCounts.map((item) => <div className="report-status-row" key={item.status}><span>{tr(statuses[item.status])}</span><strong>{item.count}</strong></div>)}
              </div>
            </section>
            <section className="card report-section report-sla-card">
              <div className="card-heading">
                <div><h2>{tr("Pencapaian SLA")}</h2><p>{tr("Jam kalender, berdasarkan target yang berlaku saat laporan dibuka.")}</p></div>
                <Link to="/settings" aria-label={tr("Buka pengaturan SLA")}><Settings2 size={17} aria-hidden="true" /></Link>
              </div>
              {data.sla.enabled && data.sla.response && data.sla.resolution ? (
                <div className="report-sla-grid">
                  <article><span>{tr("Respons pertama")}</span><strong>{data.sla.response.attainmentPercent === null ? tr("Belum ada data") : `${data.sla.response.attainmentPercent}%`}</strong><small>{data.sla.response.withinTarget} {tr(" sesuai target · ")}{data.sla.response.breached} {tr(" terlambat · ")}{data.sla.response.overdue} {tr(" belum direspons melewati target · ")}{data.sla.response.waiting} {tr(" masih dalam target · ")}{data.sla.response.unknown} {tr(" belum dapat dinilai")}</small></article>
                  <article><span>{tr("Penyelesaian")}</span><strong>{data.sla.resolution.attainmentPercent === null ? tr("Belum ada data") : `${data.sla.resolution.attainmentPercent}%`}</strong><small>{data.sla.resolution.withinTarget} {tr(" sesuai target · ")}{data.sla.resolution.breached} {tr(" melewati target")}</small></article>
                </div>
              ) : (
                <div className="report-sla-empty"><p>{tr("Pengukuran SLA belum diaktifkan. Aktifkan untuk melihat pencapaian respons dan penyelesaian pada laporan berikutnya.")}</p><Link className="button secondary small" to="/settings">{tr("Atur target SLA")}</Link></div>
              )}
              {data.sla.enabled && <p className="report-sla-footnote">{tr("Jam kalender. Respons tepat waktu ÷ (sudah direspons + belum direspons melewati target). Komentar lama tanpa peran historis dikecualikan.")}</p>}
              {data.sla.enabled && data.targets.length > 0 && <p className="report-sla-footnote">{tr("Target yang berlaku: ")}{data.targets.map((target) => `${tr(priorities[target.priority])} ${target.firstResponseHours}/${target.resolutionHours} ${tr("jam")}`).join(' · ')}</p>}
            </section>
          </div>
        </>
      ) : null}
    </>
  );
}
