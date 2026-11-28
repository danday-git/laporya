import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api, { getErrorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { read, write } from '../lib/service';
import type { SavedTicketFilter } from '../lib/types';
import { Modal, notify, useConfirm } from './ui';

export function SavedTicketFilters({
  scope,
  params,
  apply,
}: {
  scope: 'mine' | 'all';
  params: Record<string, string>;
  apply: (params: Record<string, string>) => void;
}) {
  const client = useQueryClient();
  const confirm = useConfirm();
  const key = ['saved-ticket-filters', scope];
  const [name, setName] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const filters = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => read<SavedTicketFilter[]>(`/tickets/saved-filters?scope=${scope}`, signal),
  });
  const matches = (filter: SavedTicketFilter) =>
    Object.keys(filter.params).length === Object.keys(params).length &&
    Object.entries(filter.params).every(([key, value]) => params[key] === value);
  const selected = filters.data?.find((filter) => filter.id === selectedId && matches(filter))
    ?? filters.data?.find(matches);
  const save = useMutation({
    mutationFn: (filterName: string) => write<SavedTicketFilter>('/tickets/saved-filters', {
      ...params, scope, name: filterName,
    }),
    onSuccess: (filter) => {
      setName(null);
      setSelectedId(filter.id);
      void client.invalidateQueries({ queryKey: key });
      notify(tr("Filter tersimpan."));
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/tickets/saved-filters/${id}`),
    onSuccess: () => {
      setSelectedId('');
      void client.invalidateQueries({ queryKey: key });
      notify(tr("Filter dihapus."));
    },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  return (
    <div className="saved-ticket-filters">
      <label>
        <select
          aria-label={tr("Filter tersimpan")}
          value={selected?.id ?? ''}
          disabled={filters.isPending || filters.isError || !filters.data?.length}
          onChange={(event) => {
            const filter = filters.data?.find(({ id }) => id === event.target.value);
            if (filter) {
              setSelectedId(filter.id);
              apply(filter.params);
            }
          }}
        >
          <option value="" disabled>{tr("Filter tersimpan")}</option>
          {filters.data?.map((filter) => <option key={filter.id} value={filter.id}>{filter.name}</option>)}
        </select>
      </label>
      <button type="button" className="button secondary small" disabled={!Object.keys(params).length} onClick={() => {
        save.reset();
        setName('');
      }}>{tr("Simpan filter")}</button>
      {selected && (
        <button type="button" className="button secondary small" disabled={remove.isPending} onClick={async () => {
          if (await confirm(tr("Hapus filter {0}?", selected.name), {
            title: tr("Hapus filter tersimpan"), confirmLabel: tr("Hapus"),
          })) remove.mutate(selected.id);
        }}>{tr("Hapus filter tersimpan")}</button>
      )}
      {filters.isError && (
        <button type="button" className="text-button" onClick={() => { void filters.refetch(); }}>
          {tr("Muat ulang filter tersimpan")}
        </button>
      )}
      {name !== null && (
        <Modal title={tr("Simpan filter")} onClose={() => { if (!save.isPending) setName(null); }}>
          <form className="saved-filter-form" onSubmit={(event) => {
            event.preventDefault();
            if (name.trim() && !save.isPending) save.mutate(name.trim());
          }}>
            <label>
              <span>{tr("Nama filter")}</span>
              <input value={name} maxLength={60} required disabled={save.isPending} onChange={(event) => setName(event.target.value)} />
            </label>
            {save.isError && <p className="inline-error" role="alert">{getErrorMessage(save.error)}</p>}
            <button className="button primary" disabled={save.isPending || !name.trim()}>
              {save.isPending ? tr("Menyimpan…") : tr("Simpan")}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
