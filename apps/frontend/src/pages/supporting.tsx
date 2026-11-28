import { tr, useLanguage } from '../lib/i18n';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Save } from 'lucide-react';
import api, { getErrorMessage } from '../lib/api';
import { read } from '../lib/service';
import { useSession } from '../lib/session';
import {
  priorities,
  roles,
  type Activity,
  type Priority,
  type SlaSettings,
} from '../lib/types';
import { setReportLocale, type ReportLocale } from '../lib/report-locale';
import { Avatar, ErrorState, Loading, notify, PageHeader, useUnsaved } from '../components/ui';
import { ActivityTimeline } from './detail';
export function ActivityPage() {
  useLanguage();
  const query = useQuery({
    queryKey: ['activities'],
    queryFn: ({ signal }) => read<Activity[]>('/activities', signal),
  });
  return (
    <>
      <PageHeader
        title={tr("Aktivitas Workspace")}
        description={tr("50 aktivitas tiket terbaru yang tercatat, paling baru lebih dahulu.")}
      />
      <section className="card activity-page">
        {query.isPending ? (
          <Loading label={tr("Memuat aktivitas…")} />
        ) : query.isError ? (
          <ErrorState
            error={tr(query.error)}
            retry={() => {
              void query.refetch();
            }}
          />
        ) : (
          <ActivityTimeline events={query.data ?? []} />
        )}
      </section>
    </>
  );
}
export function SettingsPage() {
  const reportLocale = useLanguage();
  const { session } = useSession();
  const user = session!.user;
  const support = user.role !== 'EMPLOYEE';
  const admin = user.role === 'ADMIN';
  return (
    <>
      <PageHeader
        title={tr("Pengaturan")}
        description={tr("Kelola preferensi, target layanan, dan laporan workspace.")}
      />
      <div className="settings-layout">
        <section className="card settings-section">
          <div className="settings-section-heading">
            <div>
              <h2>{tr("Profil akun")}</h2>
              <p>{tr("Informasi akun yang sedang digunakan.")}</p>
            </div>
          </div>
          <div className="profile-intro">
            <Avatar name={user.name} />
            <div>
              <h2>{user.name}</h2>
              <p>{tr(roles[user.role])}</p>
            </div>
          </div>
          <dl className="account-details">
            <dt>Email</dt>
            <dd>{user.email}</dd>
            <dt>{tr("Peran")}</dt>
            <dd>{tr(roles[user.role])}</dd>
            <dt>Workspace</dt>
            <dd>{session!.workspace}</dd>
          </dl>
          <p className="profile-note">
            {tr("Nama, peran, dan akses akun dikelola oleh admin workspace. Hubungi admin bila informasi perlu diperbarui.")}</p>
        </section>

        <section className="card settings-section">
          <div className="settings-section-heading">
            <div>
              <h2>{tr("Bahasa aplikasi")}</h2>
              <p>{tr("Pilih bahasa antarmuka dan format laporan.")}</p>
            </div>
          </div>
          <label className="settings-preference-field">
            <span id="app-language-label">{tr("Bahasa")}</span>
            <select aria-labelledby="app-language-label"
              value={reportLocale}
              onChange={(event) => {
                const locale = event.target.value as ReportLocale;
                setReportLocale(locale);
              }}
            >
              <option value="id-ID">Bahasa Indonesia</option>
              <option value="en-US">English (US)</option>
            </select>
          </label>
          {support && <Link className="settings-report-link" to="/reports">
            <BarChart3 size={17} aria-hidden="true" />
            {tr("Buka laporan tiket")}</Link>}
        </section>

        {support && <SlaSettingsSection admin={admin} />}
      </div>
    </>
  );
}

const priorityOrder: Priority[] = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'];
function SlaSettingsSection({ admin }: { admin: boolean }) {
  useLanguage();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['settings', 'sla'],
    queryFn: ({ signal }) => read<SlaSettings>('/settings/sla', signal),
  });
  const [draft, setDraft] = useState<SlaSettings | null>(null);
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  useEffect(() => {
    if (query.data && !dirty) setDraft(query.data);
  }, [query.data, dirty]);
  const save = useMutation({
    mutationFn: async (value: SlaSettings) =>
      (await api.put<{ data: SlaSettings }>('/settings/sla', {
        enabled: value.enabled,
        targets: value.targets.map(({ priority, firstResponseHours, resolutionHours }) => ({ priority, firstResponseHours, resolutionHours })),
      })).data.data,
    onSuccess: (value) => {
      setDraft(value);
      setDirty(false);
      client.setQueryData(['settings', 'sla'], value);
      void client.invalidateQueries({ queryKey: ['reports'] });
      notify(tr("Target SLA berhasil disimpan."));
    },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  if (query.isPending) return <section className="card settings-section"><Loading label={tr("Memuat pengaturan SLA…")} /></section>;
  if (query.isError || !draft)
    return (
      <section className="card settings-section">
        <div className="settings-section-heading"><div><h2>{tr("Target SLA")}</h2><p>{tr("Pengaturan layanan workspace.")}</p></div></div>
        <ErrorState error={tr(query.error)} retry={() => { void query.refetch(); }} />
      </section>
    );
  const updateTarget = (priority: Priority, field: 'firstResponseHours' | 'resolutionHours', value: number) => {
    setDirty(true);
    setDraft((current) => current && ({
      ...current,
      targets: current.targets.map((target) => target.priority === priority ? { ...target, [field]: value } : target),
    }));
  };
  return (
    <section className="card settings-section settings-sla-section">
      <div className="settings-section-heading">
        <div>
          <h2>{tr("Target SLA")}</h2>
          <p>{tr("Target waktu respons pertama dan penyelesaian berdasarkan prioritas.")}</p>
        </div>
      </div>
      <form onSubmit={(event) => { event.preventDefault(); if (draft) save.mutate(draft); }}>
        <label className="settings-sla-toggle">
          <input
            type="checkbox"
            checked={draft.enabled}
            disabled={!admin || save.isPending}
            onChange={(event) => { setDirty(true); setDraft({ ...draft, enabled: event.target.checked }); }}
          />
          <span><strong>{tr("Aktifkan pengukuran SLA")}</strong><small>{tr("Target ini digunakan pada laporan tiket.")}</small></span>
        </label>
        <div className="settings-sla-grid" role="group" aria-label={tr("Target SLA berdasarkan prioritas")}>
          <div className="settings-sla-row settings-sla-header" aria-hidden="true">
            <span>{tr("Prioritas")}</span><span>{tr("Respons pertama")}</span><span>{tr("Penyelesaian")}</span>
          </div>
          {priorityOrder.map((priority) => {
            const target = draft.targets.find((item) => item.priority === priority);
            if (!target) return null;
            return (
              <div className="settings-sla-row" key={priority}>
                <strong><span className={`badge badge-${priority.toLowerCase()}`}>{tr(priorities[priority])}</span></strong>
                <label>
                  <span id={`sla-response-${priority}`} className="sr-only">{tr("Target respons pertama untuk prioritas ")}{tr(priorities[priority])} {tr(" dalam jam")}</span>
                  <input aria-labelledby={`sla-response-${priority}`} type="number" min="1" max="8760" step="1" required value={target.firstResponseHours}
                    disabled={!admin || save.isPending}
                    onChange={(event) => updateTarget(priority, 'firstResponseHours', Number(event.target.value))} />
                  <small>{tr("jam")}</small>
                </label>
                <label>
                  <span id={`sla-resolution-${priority}`} className="sr-only">{tr("Target penyelesaian untuk prioritas ")}{tr(priorities[priority])} {tr(" dalam jam")}</span>
                  <input aria-labelledby={`sla-resolution-${priority}`} type="number" min="1" max="8760" step="1" required value={target.resolutionHours}
                    disabled={!admin || save.isPending}
                    onChange={(event) => updateTarget(priority, 'resolutionHours', Number(event.target.value))} />
                  <small>{tr("jam")}</small>
                </label>
              </div>
            );
          })}
        </div>
        <p className="settings-sla-note">{tr("Dihitung sebagai jam kalender, termasuk akhir pekan. Pengaturan ini menjadi pembanding di laporan, tanpa mengubah status tiket atau mengirim pengingat otomatis.")}</p>
        {admin && (
          <div className="settings-sla-actions">
            {dirty && <span className="field-hint" role="status">{tr("Perubahan belum tersimpan.")}</span>}
            <button className="button primary" type="submit" disabled={save.isPending || !dirty}>
              <Save size={16} aria-hidden="true" />
              {save.isPending ? tr("Menyimpan…") : tr("Simpan target SLA")}
            </button>
          </div>
        )}
        {!admin && <p className="profile-note">{tr("Hanya admin workspace yang dapat mengubah target ini.")}</p>}
      </form>
    </section>
  );
}
