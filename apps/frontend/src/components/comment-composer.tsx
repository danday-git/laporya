import { tr, useLanguage } from '../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Send, Paperclip, X } from 'lucide-react';
import api, { getErrorMessage, isApiError } from '../lib/api';
import { useSession } from '../lib/session';
import { useDismissible } from '../lib/use-dismissible';
import { read, refreshData } from '../lib/service';
import { roles, type Directory, type QuoteSource } from '../lib/types';
import { Field, Spinner, notify, useConfirm } from './ui';
import { IMAGE_ACCEPT, MAX_COMMENT_IMAGES, imageInputError, QuoteBlock } from './comment-media';
type PendingImage = { id: string; file: File; url: string };
const commentSchema = z.object({
  body: z.string().trim().max(5000, tr("Balasan maksimal 5.000 karakter.")),
});
export function CommentComposer({
  ticketId,
  onDirty,
  quote,
  onClearQuote,
  onSending,
  inlineFeedbackOnly = false,
}: {
  ticketId: string;
  onDirty: (dirty: boolean) => void;
  quote: QuoteSource | null;
  onClearQuote: () => void;
  onSending: (sending: boolean) => void;
  inlineFeedbackOnly?: boolean;
}) {
  useLanguage();
  const [images, setImages] = useState<PendingImage[]>([]);
  const imagesRef = useRef<PendingImage[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const queue = useRef(Promise.resolve());
  const imageJobs = useRef(0);
  const mounted = useRef(true);
  const [processing, setProcessing] = useState(false);
  const [imageFeedback, setImageFeedback] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const submitting = useRef(false);
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      imagesRef.current.forEach((image) => URL.revokeObjectURL(image.url));
    };
  }, []);
  const removeImage = (id: string) => {
    const image = imagesRef.current.find((item) => item.id === id);
    if (image) URL.revokeObjectURL(image.url);
    imagesRef.current = imagesRef.current.filter((item) => item.id !== id);
    setImages(imagesRef.current);
    textarea.current?.focus();
  };
  const addImages = (incoming: File[]) => {
    if (submitting.current || !incoming.length) return;
    imageJobs.current++;
    setProcessing(true);
    queue.current = queue.current
      .then(async () => {
        let added = 0,
          overflow = 0;
        const issues: string[] = [];
        for (const file of incoming) {
          if (!mounted.current) break;
          const validation = imageInputError(file);
          if (validation) {
            issues.push(`${file.name || tr("Gambar")}: ${validation}`);
            continue;
          }
          if (imagesRef.current.length >= MAX_COMMENT_IMAGES) {
            overflow++;
            continue;
          }
          const url = URL.createObjectURL(file);
          try {
            await new Promise<void>((resolve, reject) => {
              const image = new Image();
              image.onload = () =>
                image.naturalWidth * image.naturalHeight <= 25_000_000
                  ? resolve()
                  : reject(new Error(tr("Gambar maksimal 25 megapiksel.")));
              image.onerror = () =>
                reject(new Error(tr("Isi gambar tidak dapat dibaca. Pilih file gambar yang valid.")));
              image.src = url;
            });
            if (!mounted.current) {
              URL.revokeObjectURL(url);
              break;
            }
            imagesRef.current = [...imagesRef.current, { id: crypto.randomUUID(), file, url }];
            setImages(imagesRef.current);
            added++;
          } catch (error) {
            URL.revokeObjectURL(url);
            issues.push(
              `${file.name || tr("Gambar")}: ${error instanceof Error ? error.message : tr("Gambar tidak dapat diproses.")}`,
            );
          }
        }
        if (mounted.current) {
          setImageFeedback(
            [
              added ? tr("{0} gambar ditambahkan.", added) : '',
              overflow
                ? tr("{0} gambar tidak ditambahkan karena batas 10 gambar per balasan.", overflow)
                : '',
              ...issues,
            ]
              .filter(Boolean)
              .join(' '),
          );
          imageJobs.current--;
          setProcessing(imageJobs.current > 0);
        }
      })
      .catch(() => {
        imageJobs.current--;
        if (mounted.current) {
          setProcessing(imageJobs.current > 0);
          setImageFeedback(
            tr("Gambar belum dapat diproses. Coba tambahkan kembali melalui tombol gambar."),
          );
        }
      });
  };
  const client = useQueryClient();
  const confirm = useConfirm();
  const { session } = useSession();
  const textarea = useRef<HTMLTextAreaElement | null>(null);
  const [mentionQuery, setMentionQuery] = useState<{
    text: string;
    start: number;
    end: number;
  } | null>(null);
  const key = `lapor-draft-comment-${session!.user.id}-${ticketId}`;
  const mentionStorageKey = `${key}-mentions`;
  const [mentionRefs, setMentionRefs] = useState<{ key: string; display: string }[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(mentionStorageKey) ?? '[]') as {
        key: string;
        display: string;
      }[];
    } catch {
      return [];
    }
  });
  const directory = useQuery({
    queryKey: ['directory'],
    queryFn: ({ signal }) => read<Directory>('/directory', signal),
    enabled: !!mentionQuery,
  });
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    setError,
    clearErrors,
    formState: { errors, isDirty },
  } = useForm<{ body: string }>({
    resolver: zodResolver(commentSchema),
    defaultValues: { body: (() => { try { return sessionStorage.getItem(key) ?? ''; } catch { return ''; } })() },
  });
  const body = watch('body');
  const activeMentions = mentionRefs.filter((mention) => body.includes(mention.display));
  const bodyField = register('body');
  const mentionOptions = (() => {
    if (!mentionQuery || !directory.data) return [];
    const search = mentionQuery.text.toLocaleLowerCase();
    return [
      ...directory.data.users.map((user) => ({
        type: 'user' as const,
        id: user.id,
        name: user.name,
        note: user.email ?? tr(roles[user.role]),
      })),
      ...directory.data.groups.map((group) => ({
        type: 'group' as const,
        id: group.id,
        name: group.name,
        note: tr("{0} anggota", group.memberCount),
      })),
    ]
      .filter((option) => option.name.toLocaleLowerCase().includes(search))
      .slice(0, 8);
  })();
  const selectMention = (option: (typeof mentionOptions)[number]) => {
    if (!mentionQuery) return;
    const display = `@${option.name}`;
    const mention = `${option.type}:${option.id}`;
    const next = `${body.slice(0, mentionQuery.start)}${display} ${body.slice(mentionQuery.end)}`;
    const cursor = mentionQuery.start + display.length + 1;
    setMentionRefs((current) =>
      current.some((item) => item.key === mention && item.display === display)
        ? current
        : [...current, { key: mention, display }],
    );
    setValue('body', next, { shouldDirty: true, shouldValidate: true });
    setMentionQuery(null);
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(cursor, cursor);
    });
  };
  const mentionPopup = useDismissible<HTMLDivElement>(!!mentionQuery, (reason) => {
    setMentionQuery(null);
    if (reason === 'escape') textarea.current?.focus();
  });
  useEffect(() => {
    onDirty(isDirty || !!body || images.length > 0 || !!quote || processing);
    try {
      if (body) sessionStorage.setItem(key, body);
      else sessionStorage.removeItem(key);
      if (mentionRefs.length) sessionStorage.setItem(mentionStorageKey, JSON.stringify(mentionRefs));
      else sessionStorage.removeItem(mentionStorageKey);
    } catch { /* The composer keeps the current draft in memory when browser storage is blocked. */ }
  }, [
    body,
    isDirty,
    key,
    mentionRefs,
    mentionStorageKey,
    onDirty,
    images.length,
    quote,
    processing,
  ]);
  useEffect(() => {
    if (quote) {
      textarea.current?.focus();
      textarea.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }, [quote]);
  const mutation = useMutation({
    mutationFn: async (v: { body: string; mentions: string[] }) => {
      const fingerprint = JSON.stringify([v, quote?.id, images.map((image) => image.id)]);
      if (!request.current || request.current.fingerprint !== fingerprint)
        request.current = { fingerprint, id: crypto.randomUUID() };
      const data = {
        ...v,
        ...(quote ? { quoted_comment_id: quote.id } : {}),
        client_request_id: request.current.id,
      };
      const endpoint = `/tickets/${ticketId}/comments`;
      let confirmation: string | undefined;
      const send = () => {
        if (!images.length) return api.post(endpoint, { ...data, mention_confirmation: confirmation }, { suppressErrorToast: inlineFeedbackOnly });
        const multipart = new FormData();
        multipart.append('body', data.body);
        multipart.append('mentions', JSON.stringify(data.mentions));
        multipart.append('client_request_id', data.client_request_id);
        if (quote) multipart.append('quoted_comment_id', quote.id);
        if (confirmation) multipart.append('mention_confirmation', confirmation);
        images.forEach((image) => multipart.append('images', image.file));
        return api.post(endpoint, multipart, {
          suppressErrorToast: inlineFeedbackOnly,
          headers: { 'Content-Type': null },
          timeout: 120000,
          onUploadProgress: (event) =>
            setUploadProgress(event.total ? Math.round((event.loaded / event.total) * 100) : null),
        });
      };
      while (true) {
        try {
          await send();
          return true;
        } catch (error) {
          const requested = isApiError(error) && error.response?.status === 422
            ? error.response.data.details?.mention_confirmation?.[0]
            : undefined;
          if (!requested || !/^[0-9a-f]{64}$/.test(requested) || requested === confirmation) throw error;
          setUploadProgress(null);
          const accepted = await confirm(
            tr('Penerima baru akan dapat membaca riwayat tiket dan membuka lampirannya. Bagikan akses dan kirim balasan?'),
            { title: tr('Bagikan akses tiket?'), confirmLabel: tr('Bagikan dan kirim') },
          );
          if (!accepted) return false;
          confirmation = requested;
        }
      }
    },
    onSettled: () => {
      submitting.current = false;
      setUploadProgress(null);
    },
    onSuccess: async (sent) => {
      if (!sent) return;
      imagesRef.current.forEach((image) => URL.revokeObjectURL(image.url));
      imagesRef.current = [];
      setImages([]);
      setImageFeedback('');
      onClearQuote();
      request.current = null;
      reset({ body: '' });
      setMentionRefs([]);
      onDirty(false);
      try {
        sessionStorage.removeItem(key);
        sessionStorage.removeItem(mentionStorageKey);
      } catch { /* Sending succeeded even when browser storage is blocked. */ }
      if (!inlineFeedbackOnly) notify(tr("Balasan berhasil dikirim."));
      await refreshData(client);
    },
  });
  useEffect(() => {
    onSending(mutation.isPending);
  }, [mutation.isPending, onSending]);
  return (
    <form
      className={`composer ${dragging ? 'composer-dragging' : ''}`}
      aria-busy={mutation.isPending || processing}
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        dragDepth.current++;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        addImages(Array.from(event.dataTransfer.files));
      }}
      onSubmit={handleSubmit((v) => {
        if (submitting.current || imageJobs.current > 0) return;
        if (!v.body.trim() && !images.length) {
          setError(
            'body',
            { message: tr("Tulis balasan atau tambahkan minimal satu gambar.") },
            { shouldFocus: true },
          );
          return;
        }
        if (images.length > MAX_COMMENT_IMAGES) {
          setImageFeedback(
            tr("Maksimal 10 gambar per balasan. Hapus gambar tambahan sebelum mengirim."),
          );
          return;
        }
        submitting.current = true;
        mutation.mutate({
          ...v,
          mentions: mentionRefs.filter((mention) => v.body.includes(mention.display)).map((mention) => mention.key),
        });
      })}
      noValidate
    >
      {quote && (
        <div className="composer-quote">
          <div className="composer-quote-heading">
            <span>{tr("Membalas dengan kutipan")}</span>
            <button
              type="button"
              className="icon-button"
              aria-label={tr("Batalkan kutipan")}
              disabled={mutation.isPending}
              onClick={() => {
                onClearQuote();
                textarea.current?.focus();
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <QuoteBlock source={quote} pending />
        </div>
      )}
      {dragging && (
        <p className="drop-feedback" role="status">
          {tr("Lepaskan gambar untuk dilampirkan.")}</p>
      )}
      <Field
        id="body"
        label={tr("Tulis balasan")}
        error={tr(errors.body?.message)}
        hint={tr("Ketik @ untuk menyebut pengguna atau satu grup divisi.")}
      >
        <div className="mention-composer" ref={mentionPopup}>
          <textarea
            id="body"
            autoComplete="off"
            rows={3}
            maxLength={5000}
            disabled={mutation.isPending}
            placeholder={tr("Tambahkan informasi atau tindak lanjut…")}
            aria-invalid={!!errors.body}
            aria-describedby={errors.body ? 'body-error' : 'body-hint'}
            {...bodyField}
            ref={(element) => {
              bodyField.ref(element);
              textarea.current = element;
            }}
            onPaste={(event) => {
              const files = Array.from(event.clipboardData.items)
                .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
                .map((item) => item.getAsFile())
                .filter((file): file is File => !!file);
              // Preserve ordinary text paste, including when clipboard contains text + images.
              if (files.length) {
                clearErrors('body');
                addImages(files);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setMentionQuery(null);
            }}
            onChange={(event) => {
              void bodyField.onChange(event);
              const nextValue = event.currentTarget.value;
              setMentionRefs((current) =>
                current.filter((mention) => nextValue.includes(mention.display)),
              );
              const before = event.currentTarget.value.slice(0, event.currentTarget.selectionStart);
              const match = /(?:^|\s)@([\p{L}\p{N}._-]*)$/u.exec(before);
              if (match) {
                const start = before.length - match[0].length + match[0].lastIndexOf('@');
                setMentionQuery({ text: match[1], start, end: event.currentTarget.selectionStart });
              } else setMentionQuery(null);
            }}
          />
          {!!mentionQuery && mentionOptions.length > 0 && (
            <div className="mention-options" role="listbox" aria-label={tr("Saran mention")}>
              {mentionOptions.map((option) => (
                <button
                  key={`${option.type}:${option.id}`}
                  type="button"
                  role="option"
                  aria-selected="false"
                  className="mention-option"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectMention(option)}
                >
                  <strong>@{option.name}</strong>
                  <span>{option.type === 'group' ? tr("Grup · {0}", option.note) : option.note}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </Field>
      <div className="composer-attachments">
        <div className="attachment-toolbar">
          <input
            ref={fileInput}
            type="file"
            name="images"
            accept={IMAGE_ACCEPT}
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-label={tr("Pilih gambar untuk balasan")}
            disabled={mutation.isPending || processing}
            onChange={(event) => {
              clearErrors('body');
              addImages(Array.from(event.currentTarget.files ?? []));
              event.currentTarget.value = '';
            }}
          />
          <button
            type="button"
            className="button secondary small"
            disabled={mutation.isPending || processing || session?.publicDemo === true}
            onClick={() => fileInput.current?.click()}
          >
            <Paperclip size={16} aria-hidden="true" /> {tr(" Tambah Gambar")}</button>
          <span className="attachment-count" role="status">
            {images.length}{tr("/10 gambar")}</span>
        </div>
        <p className="field-hint">
          {session?.publicDemo
            ? tr("Unggah gambar dinonaktifkan pada demo publik.")
            : tr("PNG, JPEG, WebP statis · maks. 5 MB/gambar. Tempel gambar di area balasan atau seret ke sini.")}</p>
        {images.length > 0 && (
          <ul className="attachment-previews" aria-label={tr("Gambar yang akan dikirim")}>
            {images.map((image, index) => (
              <li key={image.id}>
                <img
                  src={image.url}
                  width={140}
                  height={100}
                  alt={`Preview ${index + 1}: ${image.file.name}`}
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={tr("Hapus gambar {0}: {1}", index + 1, image.file.name)}
                  disabled={mutation.isPending}
                  onClick={() => removeImage(image.id)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
                <span title={image.file.name}>{image.file.name}</span>
              </li>
            ))}
          </ul>
        )}
        {processing && (
          <p className="field-hint" role="status">
            {tr("Memproses gambar…")}</p>
        )}
        {imageFeedback && (
          <p className="attachment-feedback" role="status">
            {tr(imageFeedback)}
          </p>
        )}
      </div>
      {mutation.isError && (
        <p className="inline-error" role="alert">
          {getErrorMessage(mutation.error)}
        </p>
      )}
      {activeMentions.length > 0 && (
        <p id="comment-sharing-note" className="field-hint">
          {tr('Saat dikirim, orang atau anggota grup yang disebut dapat membuka tiket ini, termasuk riwayat dan lampirannya.')}
        </p>
      )}
      <div className="composer-actions">
        {mutation.isSuccess && !body && (
          <span className="saved-feedback" role="status">
            {tr("Balasan berhasil dikirim.")}</span>
        )}
        {mutation.isPending && images.length > 0 && (
          <span role="status" className="upload-status">
            {uploadProgress !== null && uploadProgress < 100
              ? tr("Mengunggah gambar {0}%…", uploadProgress)
              : tr("Menyimpan balasan dan gambar…")}
          </span>
        )}
        <button type="submit" className="button primary" aria-describedby={activeMentions.length ? 'comment-sharing-note' : undefined} disabled={mutation.isPending || processing}>
          {mutation.isPending ? <Spinner /> : <Send size={15} aria-hidden="true" />}{' '}
          {mutation.isPending ? tr("Mengirim…") : tr("Kirim Balasan")}
        </button>
      </div>
    </form>
  );
}
