import { tr, useLanguage } from '../lib/i18n';
import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import api, { getErrorMessage } from '../lib/api';
import { read, write, refreshData } from '../lib/service';
import { useSession } from '../lib/session';
import { roles, type User } from '../lib/types';
import {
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

const userSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, tr("Nama minimal 2 karakter."))
    .max(100, tr("Nama maksimal 100 karakter. Gunakan nama yang lebih singkat.")),
  email: z
    .string()
    .trim()
    .email(tr("Masukkan email yang valid, misalnya nama@perusahaan.com."))
    .max(254, tr("Email terlalu panjang. Gunakan email maksimal 254 karakter.")),
  password: z.string(),
  role: z.enum(['EMPLOYEE', 'IT_SUPPORT', 'ADMIN']),
  is_active: z.boolean(),
});

function UserForm({ user, close }: { user?: User; close: () => void }) {
  useLanguage();
  const formId = useId();
  const confirm = useConfirm();
  const client = useQueryClient();
  const { session } = useSession();
  const schema = userSchema.superRefine((value, context) => {
    if ((!user || value.password) && (value.password.length < 8 || value.password.length > 128))
      context.addIssue({
        code: 'custom',
        path: ['password'],
        message: tr("Kata sandi harus 8–128 karakter."),
      });
  });
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty, submitCount },
  } = useForm<z.infer<typeof userSchema>>({
    resolver: zodResolver(schema),
    shouldFocusError: false,
    defaultValues: {
      name: user?.name ?? '',
      email: user?.email ?? '',
      role: user?.role ?? 'EMPLOYEE',
      password: '',
      is_active: user?.isActive ?? true,
    },
  });
  const mutation = useMutation({
    mutationFn: (value: z.infer<typeof userSchema>) => {
      const profile = { name: value.name, email: value.email, role: value.role };
      return user
        ? write(
            `/users/${user.id}`,
            {
              ...profile,
              is_active: value.is_active,
              ...(value.password ? { password: value.password } : {}),
            },
            'patch',
          )
        : write('/users', { ...profile, password: value.password });
    },
    onSuccess: async () => {
      close();
      notify(user ? tr("Pengguna berhasil diperbarui.") : tr("Pengguna berhasil ditambahkan."));
      await refreshData(client);
      if (user?.id === session?.user.id) await client.invalidateQueries({ queryKey: ['session'] });
    },
  });
  const dismiss = async () => {
    if (mutation.isPending) return;
    if (
      !isDirty ||
      (await confirm(tr("Tutup form dan buang perubahan yang belum disimpan?"), {
        title: tr("Tutup form?"),
        confirmLabel: tr("Buang Perubahan"),
      }))
    )
      close();
  };
  return (
    <Modal
      title={user ? tr("Edit Pengguna") : tr("Tambah Pengguna")}
      onClose={dismiss}
      footer={
        <div className="form-actions">
          <button
            className="button secondary"
            type="button"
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
            {mutation.isPending ? tr("Menyimpan…") : user ? tr("Simpan Perubahan") : tr("Buat Pengguna")}
          </button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit((value) => mutation.mutate(value))} noValidate>
        <ValidationSummary
          attempt={submitCount}
          issues={[
            { id: 'name', label: tr("Nama"), message: errors.name?.message },
            { id: 'user-email', label: 'Email', message: errors.email?.message },
            { id: 'new-password', label: tr("Kata sandi"), message: errors.password?.message },
          ]}
        />
        <fieldset className="user-form-fields" disabled={mutation.isPending}>
          <Field id="name" label={tr("Nama *")} error={tr(errors.name?.message)}>
            <input
              id="name"
              required
              maxLength={100}
              autoComplete="off"
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'name-error' : undefined}
              {...register('name')}
            />
          </Field>
          <Field id="user-email" label="Email *" error={tr(errors.email?.message)}>
            <input
              id="user-email"
              required
              type="email"
              spellCheck={false}
              autoCapitalize="none"
              maxLength={254}
              autoComplete="off"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'user-email-error' : undefined}
              {...register('email')}
            />
          </Field>
          <Field id="role" label={tr("Peran")}>
            <select id="role" {...register('role')}>
              {Object.entries(roles).map(([value, label]) => (
                <option key={value} value={value}>
                  {tr(label)}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id="new-password"
            label={user ? tr("Kata sandi baru (opsional)") : tr("Kata sandi awal *")}
            error={tr(errors.password?.message)}
            hint={
              user
                ? tr("Kosongkan untuk mempertahankan kata sandi. Minimal 8 karakter.")
                : tr("Minimal 8 karakter.")
            }
          >
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              maxLength={128}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'new-password-error' : 'new-password-hint'}
              {...register('password')}
            />
          </Field>
          {user && (
            <label className="user-active-field">
              <input type="checkbox" {...register('is_active')} /> {tr(" Akun aktif")}</label>
          )}
        </fieldset>
        {user && (
          <p className="field-hint user-session-hint">
            {tr("Perubahan email, peran, kata sandi, atau penonaktifan mengakhiri sesi pengguna.")}</p>
        )}
        {mutation.isError && (
          <p className="inline-error" role="alert">
            {getErrorMessage(mutation.error)}
          </p>
        )}
      </form>
    </Modal>
  );
}

export function UsersPage() {
  useLanguage();
  const client = useQueryClient();
  const { session } = useSession();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);
  const query = useQuery({
    queryKey: ['users'],
    queryFn: ({ signal }) => read<User[]>('/users', signal),
  });
  const remove = useMutation({
    mutationFn: (user: User) => api.delete(`/users/${user.id}`),
    onSuccess: async () => {
      setDeleting(null);
      notify(tr("Pengguna dihapus. Riwayat tiket tetap tersimpan."));
      await refreshData(client);
    },
  });
  const matches = (query.data ?? []).filter((user) =>
    `${user.name} ${user.email}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  return (
    <>
      <PageHeader
        title={tr("Pengguna")}
        description={tr("Kelola akun dan akses pengguna.")}
        action={
          <button className="button primary" onClick={() => setEditing('new')}>
            <Plus size={16} aria-hidden="true" /> {tr(" Tambah Pengguna")}</button>
        }
      />
      <section className="card users-card">
        <div className="users-toolbar">
          <label>
            <span className="sr-only">{tr("Cari pengguna")}</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={tr("Cari nama atau email…")}
            />
          </label>
          <span>{query.data ? `${matches.length} pengguna` : tr("Memuat…")}</span>
        </div>
        {query.isPending ? (
          <Loading label={tr("Memuat pengguna…")} />
        ) : query.isError ? (
          <ErrorState error={tr(query.error)} retry={() => void query.refetch()} />
        ) : !matches.length ? (
          <Empty
            title={search ? tr("Pengguna tidak ditemukan") : tr("Belum ada pengguna")}
            description={
              search
                ? tr("Coba nama atau email lain.")
                : tr("Tambahkan akun untuk memberi akses ke aplikasi.")
            }
            action={
              search ? (
                <button className="button secondary" onClick={() => setSearch('')}>
                  {tr("Hapus Pencarian")}</button>
              ) : undefined
            }
          />
        ) : (
          <div className="table-scroll" tabIndex={0} role="region" aria-label={tr("Tabel pengguna")}>
            <table className="users-table">
              <thead>
                <tr>
                  <th scope="col">{tr("Pengguna")}</th>
                  <th scope="col">{tr("Peran")}</th>
                  <th scope="col">Status</th>
                  <th scope="col">{tr("Aksi")}</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <strong>{user.name}</strong>
                      <span className="user-email">{user.email}</span>
                    </td>
                    <td>{tr(roles[user.role])}</td>
                    <td>
                      <span className={`access-label ${user.isActive ? 'enabled' : ''}`}>
                        {user.isActive ? tr("Aktif") : tr("Nonaktif")}
                      </span>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="button secondary small"
                          aria-label={tr("Edit {0}", user.name)}
                          onClick={() => setEditing(user)}
                        >
                          Edit
                        </button>
                        <button
                          className="button secondary small user-delete-button"
                          aria-label={tr("Hapus {0}", user.name)}
                          disabled={user.id === session?.user.id || remove.isPending}
                          title={
                            user.id === session?.user.id
                              ? tr("Akun yang sedang dipakai tidak dapat dihapus")
                              : tr("Hapus {0}", user.name)
                          }
                          onClick={() => {
                            remove.reset();
                            setDeleting(user);
                          }}
                        >
                          {tr("Hapus")}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editing && (
        <UserForm user={editing === 'new' ? undefined : editing} close={() => setEditing(null)} />
      )}
      {deleting && (
        <Modal
          title={tr("Hapus Pengguna")}
          className="user-delete-dialog"
          onClose={() => {
            if (!remove.isPending) setDeleting(null);
          }}
          footer={
            <div className="form-actions">
              <button
                className="button secondary"
                disabled={remove.isPending}
                onClick={() => setDeleting(null)}
              >
                {tr("Batal")}</button>
              <button
                className="button danger-button"
                disabled={remove.isPending}
                onClick={() => remove.mutate(deleting)}
              >
                {remove.isPending && <Spinner />}
                {remove.isPending ? tr("Menghapus…") : tr("Hapus Pengguna")}
              </button>
            </div>
          }
        >
          <p>
            {tr("Hapus akun ")}<strong>{deleting.name}</strong> ({deleting.email})?
          </p>
          <p className="muted">
            {tr("Akses dan sesi akun akan diakhiri. Riwayat tiket tetap tersimpan; tiket aktif yang ditangani pengguna ini kembali menunggu penugasan.")}</p>
          {remove.isError && (
            <p className="inline-error" role="alert">
              {getErrorMessage(remove.error)}
            </p>
          )}
        </Modal>
      )}
    </>
  );
}
