import { tr, useLanguage } from '../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Paperclip, Send, X } from 'lucide-react';
import { read, refreshData, write } from '../lib/service';
import api, { getErrorMessage, isApiError } from '../lib/api';
import { useSession } from '../lib/session';
import { priorities, type Category, type Ticket } from '../lib/types';
import { IMAGE_ACCEPT, MAX_COMMENT_IMAGES, imageInputError } from '../components/comment-media';
import {
  ErrorState,
  Field,
  Loading,
  PageHeader,
  Spinner,
  useConfirm,
  useUnsaved,
  ValidationSummary,
} from '../components/ui';
const schema = z.object({
  subject: z
    .string()
    .trim()
    .min(5, tr("Judul minimal 5 karakter."))
    .max(120, tr("Judul maksimal 120 karakter.")),
  description: z
    .string()
    .trim()
    .min(10, tr("Deskripsi minimal 10 karakter."))
    .max(5000, tr("Deskripsi maksimal 5.000 karakter.")),
  category_id: z.string().uuid(tr("Pilih kategori masalah.")),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
});
type Values = z.infer<typeof schema>;
type PendingImage = { file: File; url: string };
type PendingRequest = { fingerprint: string; id: string; hasImages?: boolean };
export function NewTicketPage() {
  useLanguage();
  const { session } = useSession();
  const key = `lapor-draft-ticket-${session!.user.id}`;
  const requestKey = `${key}-request`;
  const request = useRef<PendingRequest | null>(null);
  const confirm = useConfirm();
  const [images, setImages] = useState<PendingImage[]>([]);
  const imagesRef = useRef<PendingImage[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const [imageFeedback, setImageFeedback] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [previousUpload, setPreviousUpload] = useState(() => {
    try { return !!(JSON.parse(sessionStorage.getItem(requestKey) ?? 'null') as PendingRequest | null)?.hasImages; }
    catch { return false; }
  });
  const navigate = useNavigate();
  const client = useQueryClient();
  useEffect(() => () => imagesRef.current.forEach((image) => URL.revokeObjectURL(image.url)), []);
  const addImages = (files: File[]) => {
    const next = [...imagesRef.current];
    let excess = 0;
    const errors = new Set<string>();
    for (const file of files) {
      const error = imageInputError(file);
      if (error) errors.add(error);
      else if (next.length >= MAX_COMMENT_IMAGES) excess++;
      else next.push({ file, url: URL.createObjectURL(file) });
    }
    if (excess) errors.add(tr("{0} gambar tidak ditambahkan karena batas 10 gambar.", excess));
    imagesRef.current = next;
    setImages(next);
    setImageFeedback([...errors].join(' '));
  };
  const removeImage = (url: string) => {
    URL.revokeObjectURL(url);
    imagesRef.current = imagesRef.current.filter((image) => image.url !== url);
    setImages(imagesRef.current);
    setImageFeedback('');
  };
  const [initial] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? '{}') as Partial<Values>;
    } catch {
      return {};
    }
  });
  const [draftSaved, setDraftSaved] = useState(!!(initial.subject || initial.description));
  const {
    register,
    handleSubmit,
    watch,
    setError,
    reset,
    formState: { errors, isDirty, submitCount },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    shouldFocusError: false,
    defaultValues: {
      subject: '',
      description: '',
      category_id: '',
      priority: 'MEDIUM',
      ...initial,
    },
  });
  const values = watch();
  useEffect(() => {
    if (!isDirty) return;
    try {
      sessionStorage.setItem(key, JSON.stringify(values));
      setDraftSaved(true);
    } catch {
      setDraftSaved(false);
    }
  }, [key, values, isDirty]);
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => read<Category[]>('/categories', signal),
  });
  const mutation = useMutation({
    mutationFn: async ({ values, files }: { values: Values; files: File[] }) => {
      const fingerprints = [];
      for (const file of files) {
        const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        fingerprints.push([file.name, file.type, Array.from(new Uint8Array(digest))]);
      }
      const fingerprint = JSON.stringify(files.length ? [values, fingerprints] : values);
      try {
        request.current ??= JSON.parse(sessionStorage.getItem(requestKey) ?? 'null');
      } catch { /* Keep retries usable when storage is unavailable. */ }
      if (!request.current || request.current.fingerprint !== fingerprint)
        request.current = { fingerprint, id: crypto.randomUUID(), hasImages: !!files.length };
      try { sessionStorage.setItem(requestKey, JSON.stringify(request.current)); } catch { /* Memory fallback. */ }
      const payload = { ...values, client_request_id: request.current.id };
      if (!files.length) return write<Ticket>('/tickets', payload);
      setPreviousUpload(true);
      const form = new FormData();
      for (const [field, value] of Object.entries(payload)) form.append(field, value);
      for (const file of files) form.append('images', file);
      return (await api.post<{ data: Ticket }>('/tickets', form, {
        headers: { 'Content-Type': null },
        timeout: 120000,
        onUploadProgress: ({ loaded, total }) => setUploadProgress(total ? Math.round(loaded / total * 100) : null),
      })).data.data;
    },
    onSuccess: (ticket) => {
      try {
        sessionStorage.removeItem(key);
        sessionStorage.removeItem(requestKey);
      } catch {
        /* Storage can be unavailable in private browser contexts. */
      }
      reset();
      request.current = null;
      setPreviousUpload(false);
      client.setQueryData(['tickets', ticket.id], ticket);
      void refreshData(client);
    },
    onError: (error) => {
      if (isApiError(error))
        for (const [field, messages] of Object.entries(error.response?.data.details ?? {}))
          if (field in values) setError(field as keyof Values, { message: messages[0] });
    },
    onSettled: () => {
      sending.current = false;
      setUploadProgress(null);
    },
  });
  useUnsaved(!!(values.subject || values.description || values.category_id || images.length) && !mutation.isSuccess);
  useEffect(() => {
    if (!mutation.isSuccess || !mutation.data) return;
    const ticket = mutation.data;
    navigate(`/my-tickets?preview=${ticket.id}`, {
      state: { createdTicket: { id: ticket.id, ticketNumber: ticket.ticketNumber } },
    });
  }, [mutation.isSuccess, mutation.data, navigate]);
  const priorityHint = {
    LOW: tr("Kendala kecil, pekerjaan masih dapat berjalan."),
    MEDIUM: tr("Mengganggu sebagian pekerjaan, tetapi masih ada cara sementara."),
    HIGH: tr("Pekerjaan utama terhambat dan membutuhkan bantuan segera."),
    URGENT: tr("Layanan penting berhenti atau banyak orang terdampak."),
  }[values.priority];
  return (
    <>
      <PageHeader
        title={tr("Buat Tiket")}
        description={tr("Ceritakan kendalanya agar tim support bisa membantu.")}
      />
      <section className="card form-card">
        <div className="form-intro">
          <h2>{tr("Apa yang bisa kami bantu?")}</h2>
          <p>{tr("Field bertanda * wajib diisi.")}</p>
        </div>
        {categories.isPending ? (
          <Loading label={tr("Memuat kategori…")} />
        ) : categories.isError ? (
          <ErrorState
            error={tr(categories.error)}
            retry={() => {
              void categories.refetch();
            }}
          />
        ) : (
          <form
            onSubmit={handleSubmit(async (values) => {
              if (sending.current) return;
              sending.current = true;
              const files = imagesRef.current.map((image) => image.file);
              if (previousUpload && !files.length && !(await confirm(
                tr("Unggahan sebelumnya mungkin sudah berhasil. Pilih kembali gambar yang sama untuk mencoba ulang, atau lanjutkan dengan tiket baru tanpa gambar."),
                { title: tr("Kirim tiket baru tanpa gambar?"), confirmLabel: tr("Kirim tanpa gambar") },
              ))) {
                sending.current = false;
                return;
              }
              mutation.mutate({ values, files });
            })}
            onPaste={(event) => {
              if (sending.current) return;
              const items = Array.from(event.clipboardData.items)
                .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
                .map((item) => item.getAsFile())
                .filter((file): file is File => file !== null);
              const files = items.length ? items : Array.from(event.clipboardData.files)
                .filter((file) => file.type.startsWith('image/'));
              if (!files.length) return;
              if (!event.clipboardData.types.includes('text/plain')) event.preventDefault();
              addImages(files);
            }}
            noValidate
          >
            <ValidationSummary
              attempt={submitCount}
              issues={[
                { id: 'subject', label: tr("Judul kendala"), message: errors.subject?.message },
                {
                  id: 'description',
                  label: tr("Ceritakan kendalanya"),
                  message: errors.description?.message,
                },
                {
                  id: 'category_id',
                  label: tr("Kategori masalah"),
                  message: errors.category_id?.message,
                },
                { id: 'priority', label: tr("Prioritas"), message: errors.priority?.message },
              ]}
            />
            {draftSaved &&
              !!(values.subject || values.description || values.category_id) &&
              !mutation.isSuccess && (
                <p className="draft-notice">{tr("Draf tersimpan di tab ini. Tiket belum dikirim.")}</p>
              )}
            <fieldset className="form-fields" disabled={mutation.isPending}>
              <Field
                id="subject"
                label={tr("Judul kendala *")}
                error={tr(errors.subject?.message)}
                hint={tr("Ringkas masalahmu dalam satu kalimat.")}
              >
                <input
                  id="subject"
                  required
                  maxLength={120}
                  placeholder={tr("Contoh: Wi-Fi terputus…")}
                  aria-invalid={!!errors.subject}
                  aria-describedby={errors.subject ? 'subject-error' : 'subject-hint'}
                  {...register('subject')}
                />
                <span className="field-counter">{values.subject.length}{tr("/120 karakter")}</span>
              </Field>
              <Field
                id="description"
                label={tr("Ceritakan kendalanya *")}
                error={tr(errors.description?.message)}
                hint={tr("Jelaskan kapan terjadi, pesan error, dan langkah yang sudah dicoba.")}
              >
                <textarea
                  id="description"
                  required
                  maxLength={5000}
                  rows={6}
                  placeholder={tr("Kapan kendala mulai terjadi?")}
                  aria-invalid={!!errors.description}
                  aria-describedby={errors.description ? 'description-error' : 'description-hint'}
                  {...register('description')}
                />
                <span className="field-counter">{values.description.length}{tr("/5.000 karakter")}</span>
              </Field>
              <div className="form-grid">
                <Field
                  id="category_id"
                  label={tr("Kategori masalah *")}
                  error={tr(errors.category_id?.message)}
                >
                  <select
                    id="category_id"
                    required
                    aria-invalid={!!errors.category_id}
                    aria-describedby={errors.category_id ? 'category_id-error' : undefined}
                    {...register('category_id')}
                  >
                    <option value="">{tr("Pilih kategori")}</option>
                    {categories.data?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  id="priority"
                  label={tr("Prioritas")}
                  error={tr(errors.priority?.message)}
                  hint={tr(priorityHint)}
                >
                  <select id="priority" aria-describedby="priority-hint" {...register('priority')}>
                    {Object.entries(priorities).map(([v, l]) => (
                      <option key={v} value={v}>
                        {tr(l)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="composer-attachments ticket-create-attachments" role="group" aria-label={tr("Lampiran gambar")}>
                <div className="attachment-toolbar">
                  <input
                    ref={fileInput}
                    type="file"
                    accept={IMAGE_ACCEPT}
                    multiple
                    hidden
                    aria-label={tr("Pilih gambar lampiran")}
                    onChange={(event) => {
                      addImages(Array.from(event.target.files ?? []));
                      event.target.value = '';
                    }}
                  />
                  <button type="button" className="button secondary" disabled={session?.publicDemo === true}
                    onClick={() => fileInput.current?.click()}>
                    <Paperclip size={16} aria-hidden="true" /> {tr("Lampirkan gambar")}
                  </button>
                  <span className="attachment-count" role="status">{images.length}{tr("/10 gambar")}</span>
                </div>
                <p className="field-hint">{session?.publicDemo
                  ? tr("Unggah gambar dinonaktifkan pada demo publik.")
                  : tr("Pilih atau tempel tangkapan layar. PNG, JPEG, atau WebP, maksimal 5 MB per gambar.")}</p>
                {previousUpload && !images.length && (
                  <p className="field-hint">{tr("Gambar tidak tersimpan di draf. Pilih kembali file yang sama jika ingin mencoba ulang pengiriman.")}</p>
                )}
                {!!images.length && (
                  <ul className="attachment-previews" aria-label={tr("Gambar yang akan dikirim")}>
                    {images.map(({ file, url }, index) => (
                      <li key={url}>
                        <img src={url} alt={file.name} />
                        <button type="button" className="icon-button" aria-label={tr("Hapus gambar {0}: {1}", index + 1, file.name)} onClick={() => removeImage(url)}>
                          <X size={15} aria-hidden="true" />
                        </button>
                        <span title={file.name}>{file.name}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {imageFeedback && <p className="attachment-feedback" role="status">{imageFeedback}</p>}
              </div>
            </fieldset>
            {!categories.data?.length && (
              <div className="inline-error" role="alert">
                {tr("Belum ada kategori aktif. Hubungi admin untuk menyiapkan kategori.")}</div>
            )}
            {mutation.isError && (
              <div className="inline-error" role="alert">
                {getErrorMessage(mutation.error)}
              </div>
            )}
            <div className="form-actions">
              {mutation.isPending && (
                <span className="field-hint" role="status">
                  {uploadProgress !== null && uploadProgress < 100
                    ? tr("Mengunggah gambar {0}%…", uploadProgress)
                    : tr("Menyimpan tiket, tunggu sebentar…")}</span>
              )}
              <button
                type="button"
                className="button secondary"
                disabled={mutation.isPending}
                onClick={() => navigate('/my-tickets')}
              >
                {tr("Batal")}</button>
              <button
                className="button primary"
                disabled={mutation.isPending || !categories.data?.length}
              >
                {mutation.isPending ? <Spinner /> : <Send size={16} aria-hidden="true" />}{' '}
                {mutation.isPending ? tr("Mengirim…") : tr("Kirim Tiket")}
              </button>
            </div>
          </form>
        )}
      </section>
    </>
  );
}
