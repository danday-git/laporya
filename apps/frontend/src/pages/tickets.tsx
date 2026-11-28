import { tr, useLanguage } from '../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  X,
  RefreshCw,
  RotateCcw,
  List,
  Columns3,
  GanttChart,
  ListOrdered,
} from 'lucide-react';
import api from '../lib/api';
import { read } from '../lib/service';
import {
  priorities,
  statuses,
  type Category,
  type Directory,
  type Page,
  type Ticket,
  type TicketNavigationState,
} from '../lib/types';
import {
  Empty,
  ErrorState,
  Loading,
  NewTicketLink,
  PageHeader,
  SuccessNotice,
} from '../components/ui';
import { TicketTable } from '../components/ticket-table';
import { KanbanTickets, StepperTickets, TimelineTickets } from '../components/ticket-views';
import { ticketView, type TicketViewMode } from '../lib/ticket-view-model';
import { SavedTicketFilters } from '../components/saved-ticket-filters';

const filterNames = [
  'search', 'status', 'priority', 'category_id', 'assignee_id', 'requester_id',
  'created_from', 'created_to', 'read_state', 'sort',
] as const;
const sortOptions = {
  '': 'Terakhir diperbarui',
  created_desc: 'Tiket terbaru',
  created_asc: 'Tiket terlama',
  priority_desc: 'Prioritas tertinggi',
  assignee_asc: 'Nama petugas (A–Z)',
};

export function TicketsPage({ own = false }: { own?: boolean }) {
  useLanguage();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const view = own ? 'list' : ticketView(params.get('view'));
  const limit = view === 'list' ? 20 : 100;
  const views = [
    { value: 'list', label: tr("Daftar"), icon: List },
    { value: 'kanban', label: 'Kanban', icon: Columns3 },
    { value: 'timeline', label: 'Timeline', icon: GanttChart },
    { value: 'stepper', label: tr("Detail / Alur"), icon: ListOrdered },
  ] as const;
  const changeView = (value: TicketViewMode) => {
    const next = new URLSearchParams(params);
    if (value === 'list') next.delete('view');
    else next.set('view', value);
    next.delete('page');
    next.delete('selected');
    next.delete('preview');
    setParams(next);
  };
  const created = (location.state as TicketNavigationState | null)?.createdTicket;
  const urlSearch = params.get('search') ?? '';
  const [search, setSearch] = useState(urlSearch);
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const advancedFilterRef = useRef<HTMLDivElement>(null);
  const advancedFilterTriggerRef = useRef<HTMLButtonElement>(null);
  const searchTimer = useRef<number | undefined>(undefined);
  useEffect(() => setSearch(urlSearch), [urlSearch]);
  useEffect(() => {
    if (!advancedFiltersOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!advancedFilterRef.current?.contains(event.target as Node)) {
        setAdvancedFiltersOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAdvancedFiltersOpen(false);
        advancedFilterTriggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [advancedFiltersOpen]);
  useEffect(() => {
    searchTimer.current = window.setTimeout(() => {
      if (search !== urlSearch) {
        const next = new URLSearchParams(params);
        if (search) next.set('search', search);
        else next.delete('search');
        next.delete('page');
        next.delete('selected');
        setParams(next, { replace: true });
      }
    }, 300);
    return () => window.clearTimeout(searchTimer.current);
  }, [search, urlSearch, params, setParams]);
  const page = Math.max(1, Number(params.get('page')) || 1);
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => read<Category[]>('/categories', signal),
  });
  const directory = useQuery({
    queryKey: ['directory'],
    queryFn: ({ signal }) => read<Directory>('/directory', signal),
  });
  const activeParams: Record<string, string> = {};
  for (const name of filterNames) {
    const value = params.get(name);
    if (value && !(name === 'sort' && value === 'updated_desc')) activeParams[name] = value;
  }
  const queryParams = new URLSearchParams(activeParams);
  queryParams.set('scope', own ? 'mine' : 'all');
  queryParams.set('page', String(page));
  queryParams.set('limit', String(limit));
  const query = useQuery({
    queryKey: ['tickets', own ? 'mine' : 'all', queryParams.toString()],
    queryFn: async ({ signal }) =>
      (await api.get<Page<Ticket>>(`/tickets?${queryParams}`, { signal })).data,
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
  const change = (name: string, value: string) => {
    if (name === 'search') window.clearTimeout(searchTimer.current);
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
    next.delete('selected');
    setParams(next);
  };
  const resetFilters = () => {
    window.clearTimeout(searchTimer.current);
    setSearch('');
    const next = new URLSearchParams();
    if (!own && view !== 'list') next.set('view', view);
    setParams(next, { replace: true });
    setAdvancedFiltersOpen(false);
    advancedFilterTriggerRef.current?.focus();
  };
  const filtered = Object.keys(activeParams).length > 0;
  const applyFilter = (saved: Record<string, string>) => {
    window.clearTimeout(searchTimer.current);
    const next = new URLSearchParams();
    for (const name of filterNames) if (saved[name]) next.set(name, saved[name]);
    if (!own && view !== 'list') next.set('view', view);
    setSearch(saved.search ?? '');
    setParams(next);
  };
  const advancedFilterNames = [
    'read_state',
    'created_from',
    'created_to',
    'requester_id',
    'assignee_id',
  ];
  const advancedFilterCount = advancedFilterNames.filter((name) => !!params.get(name)).length;
  const resetAdvancedFilters = () => {
    const next = new URLSearchParams(params);
    advancedFilterNames.forEach((name) => next.delete(name));
    next.delete('page');
    next.delete('selected');
    setParams(next, { replace: true });
    setAdvancedFiltersOpen(false);
    advancedFilterTriggerRef.current?.focus();
  };
  const activeFilters = [
    { name: 'search', label: tr("Pencarian"), value: params.get('search') },
    {
      name: 'status',
      label: 'Status',
      value: tr(statuses[params.get('status') as keyof typeof statuses]),
    },
    {
      name: 'priority',
      label: tr("Prioritas"),
      value: tr(priorities[params.get('priority') as keyof typeof priorities]),
    },
    {
      name: 'category_id',
      label: tr("Kategori"),
      value: params.get('category_id')
        ? (categories.data?.find((c) => c.id === params.get('category_id'))?.name ??
          tr("Kategori terpilih"))
        : null,
    },
    {
      name: 'assignee_id',
      label: tr("Petugas"),
      value: directory.data?.users.find((user) => user.id === params.get('assignee_id'))?.name,
    },
    {
      name: 'requester_id',
      label: tr("Pelapor"),
      value: directory.data?.users.find((user) => user.id === params.get('requester_id'))?.name,
    },
    { name: 'created_from', label: tr("Dari tanggal"), value: params.get('created_from') },
    { name: 'created_to', label: tr("Sampai tanggal"), value: params.get('created_to') },
    {
      name: 'read_state',
      label: tr("Pembacaan"),
      value:
        params.get('read_state') === 'unread'
          ? tr("Belum dibaca")
          : params.get('read_state') === 'read'
            ? tr("Sudah dibaca")
            : null,
    },
  ].filter((filter) => filter.value);
  return (
    <>
      <PageHeader
        title={own ? tr("Tiket Saya") : tr("Semua Tiket")}
        description={
          own
            ? tr("Pantau tiket milikmu dan tiket yang dibagikan kepadamu.")
            : tr("Temukan dan kelola seluruh permintaan bantuan di workspace.")
        }
        action={<NewTicketLink />}
      />
      {own && created && (
        <SuccessNotice
          title={tr("Tiket {0} berhasil dibuat", created.ticketNumber)}
          onDismiss={() =>
            navigate(location.pathname + location.search, { replace: true, state: null })
          }
          action={
            <Link
              className="text-button"
              to={`/my-tickets?preview=${created.id}`}
              state={location.state}
            >
              {tr("Lihat Preview Tiket")}</Link>
          }
        >
          {tr("Laporanmu sudah tercatat. Perkembangannya bisa dipantau dari daftar ini.")}</SuccessNotice>
      )}
      <section className="card list-card ticket-worklist" aria-busy={query.isFetching}>
        {!own && (
          <div className="ticket-view-toolbar">
            <label className="ticket-view-picker">
              <span className="sr-only">{tr("Tampilan tiket")}</span>
              <select
                name="view"
                aria-label={tr("Tampilan tiket")}
                value={view}
                onChange={(event) => changeView(event.target.value as TicketViewMode)}
              >
                {views.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {tr(label)}
                  </option>
                ))}
              </select>
            </label>
            <div role="group" aria-label={tr("Tampilan tiket")} className="ticket-view-switcher">
              {views.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  className={view === value ? 'active' : ''}
                  aria-pressed={view === value}
                  onClick={() => changeView(value)}
                >
                  <Icon size={16} aria-hidden="true" />
                  {tr(label)}
                </button>
              ))}
            </div>
            <span role="status">
              {query.isPlaceholderData || query.isError
                ? tr("Jumlah hasil belum diperbarui")
                : query.data
                  ? tr("{0} tiket sesuai filter", query.data.total)
                  : ''}
            </span>
          </div>
        )}
        <div className="filters">
          <label className="search-field">
            <Search size={17} aria-hidden="true" />
            <span className="sr-only">{tr("Cari nomor atau judul tiket")}</span>
            <input
              type="search"
              name="search"
              autoComplete="off"
              maxLength={200}
              placeholder={tr("Cari tiket…")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="filter-group">
            <label>
              <select
                aria-label={tr("Filter status")}
                value={params.get('status') ?? ''}
                onChange={(e) => change('status', e.target.value)}
              >
                <option value="">{tr("Semua status")}</option>
                {Object.entries(statuses).map(([v, l]) => (
                  <option key={v} value={v}>
                    {tr(l)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">{tr("Filter prioritas")}</span>
              <select
                value={params.get('priority') ?? ''}
                onChange={(e) => change('priority', e.target.value)}
              >
                <option value="">{tr("Semua prioritas")}</option>
                {Object.entries(priorities).map(([v, l]) => (
                  <option key={v} value={v}>
                    {tr(l)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">{tr("Filter kategori")}</span>
              <select
                disabled={categories.isPending || categories.isError}
                value={params.get('category_id') ?? ''}
                onChange={(e) => change('category_id', e.target.value)}
              >
                <option value="">{tr("Semua kategori")}</option>
                {categories.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {filtered && (
            <button className="button secondary small filter-reset" onClick={resetFilters}>
              <RotateCcw size={14} aria-hidden="true" />
              {tr("Reset Filter")}</button>
          )}
          <button
            className="icon-button"
            aria-label={tr("Muat ulang tiket")}
            title={tr("Muat ulang daftar tiket")}
            onClick={() => {
              void query.refetch();
            }}
            disabled={query.isFetching}
          >
            <RefreshCw size={16} className={query.isFetching ? 'spinner' : ''} aria-hidden="true" />
          </button>
          <div className="advanced-filter-control" ref={advancedFilterRef}>
            <button
              ref={advancedFilterTriggerRef}
              type="button"
              className="advanced-filter-trigger"
              aria-expanded={advancedFiltersOpen}
              aria-controls="advanced-ticket-filters"
              aria-label={tr("Filter lainnya{0}", advancedFilterCount ? tr(", {0} filter aktif", advancedFilterCount) : '')}
              onClick={() => setAdvancedFiltersOpen((open) => !open)}
            >
              <SlidersHorizontal size={15} aria-hidden="true" /> {tr(" Filter lainnya")}{advancedFilterCount > 0 && (
                <span className="advanced-filter-count" aria-hidden="true">
                  {advancedFilterCount}
                </span>
              )}
              <span className={`advanced-filter-chevron${advancedFiltersOpen ? ' is-open' : ''}`} aria-hidden="true" />
            </button>
            {advancedFiltersOpen && (
              <div
                className="advanced-filter-popover"
                id="advanced-ticket-filters"
                role="region"
                aria-label={tr("Filter tiket lainnya")}
              >
                <div className="advanced-filter-header">
                  <div>
                    <strong>{tr("Persempit tiket")}</strong>
                    <p>{tr("Filter berdasarkan waktu, pembacaan, atau pengguna.")}</p>
                  </div>
                  <div className="advanced-filter-actions">
                    {advancedFilterCount > 0 && (
                      <button type="button" className="text-button" onClick={resetAdvancedFilters}>
                        {tr("Bersihkan")}</button>
                    )}
                    <button
                      type="button"
                      className="advanced-filter-close"
                      aria-label={tr("Tutup filter lainnya")}
                      onClick={() => setAdvancedFiltersOpen(false)}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div className="advanced-filter-fields">
              <label>
                <span>{tr("Pembacaan")}</span>
                <select
                  aria-label={tr("Filter pembacaan")}
                  value={params.get('read_state') ?? ''}
                  onChange={(event) => change('read_state', event.target.value)}
                >
                  <option value="">{tr("Semua tiket")}</option>
                  <option value="unread">{tr("Belum dibaca")}</option>
                  <option value="read">{tr("Sudah dibaca")}</option>
                </select>
              </label>
              <div className="advanced-filter-date-range" role="group" aria-label={tr("Rentang tanggal dibuat")}>
                <label>
                  <span>{tr("Dibuat dari")}</span>
                  <input
                    type="date"
                    aria-label={tr("Dibuat dari tanggal")}
                    value={params.get('created_from') ?? ''}
                    max={params.get('created_to') ?? undefined}
                    onChange={(e) => change('created_from', e.target.value)}
                  />
                </label>
                <label>
                  <span>{tr("Dibuat sampai")}</span>
                  <input
                    type="date"
                    aria-label={tr("Dibuat sampai tanggal")}
                    value={params.get('created_to') ?? ''}
                    min={params.get('created_from') ?? undefined}
                    onChange={(e) => change('created_to', e.target.value)}
                  />
                </label>
              </div>
              {!own && (
                <>
                  <label>
                    <span>{tr("Pelapor")}</span>
                    <select
                      aria-label={tr("Filter pelapor")}
                      value={params.get('requester_id') ?? ''}
                      onChange={(e) => change('requester_id', e.target.value)}
                    >
                      <option value="">{tr("Semua pelapor")}</option>
                      {directory.data?.users
                        .filter((user) => user.role === 'EMPLOYEE')
                        .map((user) => (
                          <option value={user.id} key={user.id}>
                            {user.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    <span>{tr("Petugas")}</span>
                    <select
                      aria-label={tr("Filter petugas")}
                      value={params.get('assignee_id') ?? ''}
                      onChange={(e) => change('assignee_id', e.target.value)}
                    >
                      <option value="">{tr("Semua petugas")}</option>
                      {directory.data?.users
                        .filter((user) => user.role !== 'EMPLOYEE')
                        .map((user) => (
                          <option value={user.id} key={user.id}>
                            {user.name}
                          </option>
                        ))}
                    </select>
                  </label>
                </>
              )}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="ticket-list-preferences">
          <label className="ticket-sort">
            <span>{tr("Urutkan")}</span>
            <select aria-label={tr("Urutkan")} value={activeParams.sort ?? ''} onChange={(event) => change('sort', event.target.value)}>
              {Object.entries(sortOptions).map(([value, label]) => (
                <option key={value} value={value}>{tr(label)}</option>
              ))}
            </select>
          </label>
          <SavedTicketFilters key={own ? 'mine' : 'all'} scope={own ? 'mine' : 'all'} params={activeParams} apply={applyFilter} />
          {view === 'list' && <p className="ticket-preview-hint">{tr("Klik nomor atau judul tiket untuk melihat preview.")}</p>}
        </div>
        {view !== 'list' && <div className="list-context">
          <p>
            {view === 'kanban'
              ? tr("Seret kartu ke status yang diizinkan atau pilih status pada kartu. Jumlah kolom mengikuti tiket pada halaman ini.")
              : view === 'timeline'
                ? tr("Rentang waktu aktual dari dibuat hingga selesai/ditutup. Tiket aktif berjalan sampai hari ini; belum ada jadwal atau tenggat rencana.")
                : tr("Pilih tiket untuk melihat posisi penanganan dan riwayat status. Buka detail untuk membaca percakapan.")}
          </p>
        </div>}
        {!!activeFilters.length && (
          <div className="active-filters" aria-label={tr("Filter aktif")}>
            {activeFilters.map((filter) => (
              <button
                key={filter.name}
                className="filter-chip"
                aria-label={tr("Hapus filter {0}: {1}", filter.label, filter.value)}
                onClick={() => {
                  change(filter.name, '');
                  if (filter.name === 'search') setSearch('');
                }}
              >
                {filter.label}: {filter.value}
                <X size={13} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
        {query.isError && query.data && (
          <div className="inline-error list-error" role="alert">
            {tr("Daftar belum berhasil diperbarui. Data terakhir tetap ditampilkan.")}<button
              className="text-button"
              onClick={() => {
                void query.refetch();
              }}
            >
              {tr("Coba Lagi")}</button>
          </div>
        )}
        {categories.isError && (
          <div className="inline-error list-error" role="alert">
            {tr("Kategori belum tersedia.")}{' '}
            <button
              className="text-button"
              onClick={() => {
                void categories.refetch();
              }}
            >
              {tr("Coba Lagi")}</button>
          </div>
        )}
        {query.isPending ? (
          <Loading label={tr("Memuat tiket…")} />
        ) : query.isError && !query.data ? (
          <ErrorState
            error={tr(query.error)}
            retry={() => {
              void query.refetch();
            }}
          />
        ) : query.data && query.data.data.length ? (
          view === 'kanban' ? (
            <KanbanTickets
              tickets={query.data.data}
              disabled={query.isPlaceholderData || query.isError}
            />
          ) : view === 'timeline' ? (
            <TimelineTickets tickets={query.data.data} />
          ) : view === 'stepper' ? (
            <StepperTickets
              tickets={query.data.data}
              disabled={query.isPlaceholderData || query.isError}
            />
          ) : (
            <TicketTable tickets={query.data.data} own={own} />
          )
        ) : (
          <Empty
            title={
              filtered
                ? tr("Tidak ada tiket yang sesuai")
                : own
                  ? tr("Belum ada laporan darimu")
                  : tr("Antrean sedang kosong")
            }
            description={
              filtered
                ? tr("Coba ubah atau reset filter untuk melihat hasil lainnya.")
                : tr("Setiap laporan yang masuk akan tercatat di sini.")
            }
            action={
              filtered ? (
                <button className="button secondary" onClick={resetFilters}>
                  {tr("Reset Filter")}</button>
              ) : undefined
            }
          />
        )}
        <footer className="pagination">
          <span>
            {query.data?.total
              ? tr("{0}–{1} dari {2} tiket", (page - 1) * limit + 1, Math.min(page * limit, query.data.total), query.data.total)
              : tr("0 tiket")}
            {query.isFetching && !query.isPending && ' · Memperbarui…'}
          </span>
          <div>
            <button
              className="button secondary small"
              disabled={page === 1 || query.isFetching}
              onClick={() => change('page', String(page - 1))}
              aria-label={tr("Halaman sebelumnya")}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span>
              {tr("Halaman ")}{page} {tr(" dari ")}{Math.max(1, query.data?.totalPages ?? 1)}
            </span>
            <button
              className="button secondary small"
              disabled={page >= (query.data?.totalPages ?? 1) || query.isFetching}
              onClick={() => change('page', String(page + 1))}
              aria-label={tr("Halaman berikutnya")}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </footer>
      </section>
    </>
  );
}
