import { tr, useLanguage } from '../lib/i18n';
import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Tags, Users } from 'lucide-react';
import { read, write, refreshData } from '../lib/service';
import api, { getErrorMessage } from '../lib/api';
import { roles, type Category, type TeamGroup, type User } from '../lib/types';
import {
  Avatar,
  Empty,
  ErrorState,
  Field,
  Loading,
  Modal,
  notify,
  PageHeader,
  Spinner,
  useConfirm,
  ValidationSummary,
} from '../components/ui';
function CategoryForm({ category, close }: { category?: Category; close: () => void }) {
  useLanguage();
  const formId = useId();
  const confirm = useConfirm();
  const client = useQueryClient();
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty, submitCount },
  } = useForm<{ name: string }>({
    shouldFocusError: false,
    resolver: zodResolver(
      z.object({
        name: z
          .string()
          .trim()
          .min(1, tr("Nama kategori wajib diisi."))
          .max(100, tr("Nama kategori maksimal 100 karakter.")),
      }),
    ),
    defaultValues: { name: category?.name ?? '' },
  });
  const mutation = useMutation({
    mutationFn: (v: { name: string }) =>
      write(
        category ? `/categories/${category.id}` : '/categories',
        v,
        category ? 'patch' : 'post',
      ),
    onSuccess: async () => {
      notify(tr("Kategori berhasil disimpan."));
      await refreshData(client);
      close();
    },
  });
  const dismiss = async () => {
    if (mutation.isPending) return;
    if (
      !isDirty ||
      (await confirm(tr("Buang perubahan kategori yang belum disimpan?"), {
        title: tr("Tutup form?"),
        confirmLabel: tr("Buang Perubahan"),
      }))
    )
      close();
  };
  return (
    <Modal
      title={category ? tr("Edit Kategori") : tr("Tambah Kategori")}
      onClose={dismiss}
      footer={
        <div className="form-actions">
          <button
            type="button"
            className="button secondary"
            onClick={dismiss}
            disabled={mutation.isPending}
          >
            {tr("Batal")}</button>
          <button
            type="submit"
            form={formId}
            className="button primary"
            disabled={mutation.isPending}
          >
            {mutation.isPending && <Spinner />}
            {mutation.isPending ? tr("Menyimpan…") : tr("Simpan Kategori")}
          </button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate>
        <ValidationSummary
          attempt={submitCount}
          issues={[{ id: 'category-name', label: tr("Nama kategori"), message: errors.name?.message }]}
        />
        <Field id="category-name" label={tr("Nama kategori *")} error={tr(errors.name?.message)}>
          <input
            id="category-name"
            required
            maxLength={100}
            disabled={mutation.isPending}
            autoComplete="off"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'category-name-error' : undefined}
            placeholder={tr("Contoh: Internet & Jaringan")}
            {...register('name')}
          />
        </Field>
        {mutation.isError && (
          <p className="inline-error" role="alert">
            {getErrorMessage(mutation.error)}
          </p>
        )}
      </form>
    </Modal>
  );
}
export function CategoriesPage() {
  useLanguage();
  const confirm = useConfirm();
  const client = useQueryClient();
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const query = useQuery({
    queryKey: ['categories', 'all'],
    queryFn: ({ signal }) => read<Category[]>('/categories?all=true', signal),
  });
  const toggle = useMutation({
    mutationFn: (c: Category) => write(`/categories/${c.id}`, { is_active: !c.isActive }, 'patch'),
    onSuccess: async () => {
      notify(tr("Status kategori berhasil diperbarui."));
      await refreshData(client);
    },
    onError: (e) => notify(getErrorMessage(e), true),
  });
  return (
    <>
      <PageHeader
        title={tr("Kategori Layanan")}
        description={tr("Bantu pelapor mengelompokkan kendala dengan kategori yang jelas.")}
        action={
          <button className="button primary" onClick={() => setEditing('new')}>
            <Plus size={16} aria-hidden="true" />
            {tr("Tambah Kategori")}</button>
        }
      />
      <section className="card">
        {query.isPending ? (
          <Loading label={tr("Memuat kategori…")} />
        ) : query.isError ? (
          <ErrorState
            error={tr(query.error)}
            retry={() => {
              void query.refetch();
            }}
          />
        ) : query.data?.length ? (
          <ul className="category-list">
            {query.data.map((c) => (
              <li key={c.id}>
                <span className="category-icon">
                  <Tags size={19} aria-hidden="true" />
                </span>
                <div>
                  <strong>{c.name}</strong>
                  <p>
                    {c.isActive
                      ? tr("Tersedia pada form tiket baru")
                      : tr("Tidak tersedia pada form tiket baru")}
                  </p>
                </div>
                <span className={`access-label ${c.isActive ? 'enabled' : ''}`}>
                  {c.isActive ? tr("Aktif") : tr("Nonaktif")}
                </span>
                <div className="row-actions">
                  <button
                    className="button secondary small"
                    aria-label={tr("Edit {0}", c.name)}
                    onClick={() => setEditing(c)}
                  >
                    Edit
                  </button>
                  <button
                    className="button secondary small"
                    disabled={toggle.isPending}
                    onClick={async () => {
                      if (
                        await confirm(
                          tr("{0} kategori {1}? Tiket lama tetap tersimpan.", c.isActive ? tr("Nonaktifkan") : tr("Aktifkan"), c.name),
                        )
                      )
                        toggle.mutate(c);
                    }}
                  >
                    {c.isActive ? tr("Nonaktifkan") : tr("Aktifkan")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title={tr("Belum ada kategori")}
            description={tr("Tambah kategori agar karyawan dapat membuat tiket.")}
          />
        )}
      </section>
      {editing && (
        <CategoryForm
          category={editing === 'new' ? undefined : editing}
          close={() => setEditing(null)}
        />
      )}
    </>
  );
}
export function TeamPage() {
  useLanguage();
  const query = useQuery({
    queryKey: ['team'],
    queryFn: ({ signal }) => read<User[]>('/team', signal),
  });
  return (
    <>
      <PageHeader
        title={tr("Tim Support")}
        description={tr("Petugas yang aktif dan jumlah tiket yang sedang ditangani.")}
      />
      <section className="card">
        {query.isPending ? (
          <Loading label={tr("Memuat tim…")} />
        ) : query.isError ? (
          <ErrorState
            error={tr(query.error)}
            retry={() => {
              void query.refetch();
            }}
          />
        ) : query.data?.length ? (
          <ul className="category-list">
            {query.data.map((u) => (
              <li key={u.id}>
                <Avatar name={u.name} />
                <div>
                  <strong>{u.name}</strong>
                  <p>{tr(roles[u.role])}</p>
                </div>
                <span className="team-count">
                  <Users size={16} aria-hidden="true" />
                  {u.activeTickets} {tr(" tiket aktif")}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title={tr("Belum ada petugas aktif")}
            description={tr("Hubungi admin untuk menambahkan tim support.")}
          />
        )}
      </section>
    </>
  );
}

export function GroupsPage() {
  useLanguage();
  const confirm = useConfirm();
  const client = useQueryClient();
  const [name, setName] = useState('');
  const [userIds, setUserIds] = useState<string[]>([]);
  const [editing, setEditing] = useState<TeamGroup | null>(null);
  const [validation, setValidation] = useState<{ name?: string; members?: string }>({});
  const [submitCount, setSubmitCount] = useState(0);
  const users = useQuery({
    queryKey: ['users'],
    queryFn: ({ signal }) => read<User[]>('/users', signal),
  });
  const groups = useQuery({
    queryKey: ['groups'],
    queryFn: ({ signal }) => read<TeamGroup[]>('/groups', signal),
  });
  const mutation = useMutation({
    mutationFn: () =>
      editing
        ? write(`/groups/${editing.id}`, { name: name.trim(), user_ids: userIds }, 'patch')
        : write('/groups', { name: name.trim(), user_ids: userIds }),
    onSuccess: async () => {
      notify(editing ? tr("Grup berhasil diperbarui.") : tr("Grup berhasil dibuat."));
      setName('');
      setUserIds([]);
      setEditing(null);
      await refreshData(client);
    },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  const remove = useMutation({
    mutationFn: (group: TeamGroup) => api.delete(`/groups/${group.id}`),
    onSuccess: async (_result, group) => {
      notify(tr("Grup berhasil dihapus."));
      if (editing?.id === group.id) {
        setEditing(null);
        setName('');
        setUserIds([]);
        setValidation({});
        mutation.reset();
      }
      await refreshData(client);
    },
    onError: (error) => notify(getErrorMessage(error), true),
  });
  const startEditing = (group: TeamGroup) => {
    mutation.reset();
    setValidation({});
    setEditing(group);
    setName(group.name);
    setUserIds(
      group.members.filter((member) => member.user.isActive).map((member) => member.userId),
    );
    document.getElementById('group-name')?.focus();
  };
  const cancel = () => {
    setEditing(null);
    setName('');
    setUserIds([]);
    mutation.reset();
    setValidation({});
  };
  return (
    <>
      <PageHeader
        title={tr("Grup Divisi")}
        description={tr("Kelompokkan pengguna agar satu divisi bisa disebut bersama dalam balasan tiket.")}
      />
      <section className="card group-form-card">
        <div className="section-heading">
          <div>
            <h2>{editing ? tr("Edit {0}", editing.name) : tr("Buat grup divisi")}</h2>
            <p>{tr("Pengguna yang disebut lewat grup akan mendapat akses ke tiket tersebut.")}</p>
          </div>
        </div>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setSubmitCount((count) => count + 1);
            const result = z
              .object({
                name: z
                  .string()
                  .trim()
                  .min(2, tr("Nama grup minimal 2 karakter. Contoh: Keuangan."))
                  .max(100, tr("Nama grup maksimal 100 karakter.")),
                members: z
                  .array(z.string())
                  .min(1, tr("Pilih setidaknya satu anggota aktif untuk membuat grup."))
                  .max(500, tr("Satu grup dapat berisi maksimal 500 anggota.")),
              })
              .safeParse({ name, members: userIds });
            if (!result.success) {
              const fields = result.error.flatten().fieldErrors;
              setValidation({ name: fields.name?.[0], members: fields.members?.[0] });
              return;
            }
            setValidation({});
            mutation.mutate();
          }}
        >
          <ValidationSummary
            attempt={submitCount}
            issues={[
              { id: 'group-name', label: tr("Nama grup"), message: validation.name },
              { id: 'group-members', label: tr("Anggota"), message: validation.members },
            ]}
          />
          <Field id="group-name" label={tr("Nama grup")} error={tr(validation.name)}>
            <input
              id="group-name"
              name="group-name"
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              minLength={2}
              required
              disabled={mutation.isPending}
              aria-invalid={!!validation.name}
              aria-describedby={validation.name ? 'group-name-error' : undefined}
              placeholder={tr("Contoh: Keuangan")}
            />
          </Field>
          <fieldset
            id="group-members"
            tabIndex={-1}
            className="group-members"
            disabled={mutation.isPending}
            aria-describedby={validation.members ? 'group-members-error' : undefined}
          >
            <legend>{tr("Anggota")}</legend>
            {users.data
              ?.filter((user) => user.isActive)
              .map((user) => (
                <label key={user.id}>
                  <input
                    type="checkbox"
                    checked={userIds.includes(user.id)}
                    onChange={(event) =>
                      setUserIds((current) =>
                        event.target.checked
                          ? [...current, user.id]
                          : current.filter((id) => id !== user.id),
                      )
                    }
                  />
                  <span>{user.name}</span>
                  <small>{tr(roles[user.role])}</small>
                </label>
              ))}
            {users.isPending && <Loading label={tr("Memuat pengguna…")} />}
            {users.isError && <ErrorState error={tr(users.error)} retry={() => void users.refetch()} />}
          </fieldset>
          {validation.members && (
            <p className="field-error" id="group-members-error" role="alert">
              {validation.members}
            </p>
          )}
          {editing?.members.some((member) => !member.user.isActive) && (
            <p className="field-hint">
              {tr("Anggota yang sudah tidak aktif tidak disertakan saat menyimpan grup.")}</p>
          )}
          {userIds.length === 0 && (
            <p className="field-hint">{tr("Pilih setidaknya satu anggota grup.")}</p>
          )}
          {mutation.isError && (
            <p className="inline-error" role="alert">
              {getErrorMessage(mutation.error)}
            </p>
          )}
          <div className="form-actions">
            {editing && (
              <button
                className="button secondary"
                type="button"
                onClick={cancel}
                disabled={mutation.isPending}
              >
                {tr("Batal")}</button>
            )}
            <button
              className="button primary"
              disabled={mutation.isPending || users.isPending || users.isError}
            >
              {mutation.isPending && <Spinner />}
              {mutation.isPending ? tr("Menyimpan…") : editing ? tr("Simpan Grup") : tr("Buat Grup")}
            </button>
          </div>
        </form>
      </section>
      <section className="card groups-list-card" aria-label={tr("Daftar grup divisi")}>
        {groups.isPending ? (
          <Loading label={tr("Memuat grup…")} />
        ) : groups.isError ? (
          <ErrorState error={tr(groups.error)} retry={() => void groups.refetch()} />
        ) : groups.data?.length ? (
          <ul className="category-list">
            {groups.data.map((group) => (
              <li key={group.id}>
                <div className="group-summary">
                  <strong>{group.name}</strong>
                  <p>
                    {group.members.map((member) => member.user.name).join(', ') ||
                      tr("Belum ada anggota")}
                  </p>
                </div>
                <span className="team-count">{group.members.length} {tr(" anggota")}</span>
                <div className="row-actions">
                  <button
                    className="button secondary small"
                    onClick={() => startEditing(group)}
                    disabled={mutation.isPending || remove.isPending}
                  >
                    Edit
                  </button>
                  <button
                    className="button secondary small"
                    onClick={async () => {
                      if (
                        await confirm(
                          tr("Hapus grup {0}? Pengguna tetap memiliki akun dan riwayat tiket.", group.name),
                          { title: tr("Hapus grup?"), confirmLabel: tr("Hapus Grup") },
                        )
                      )
                        remove.mutate(group);
                    }}
                    disabled={remove.isPending || mutation.isPending}
                  >
                    {tr("Hapus")}</button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title={tr("Belum ada grup divisi")}
            description={tr("Buat grup agar pengguna bisa disebut bersama lewat satu mention.")}
          />
        )}
      </section>
    </>
  );
}
