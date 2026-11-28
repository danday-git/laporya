import { tr, useLanguage } from '../lib/i18n';
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, RotateCw } from 'lucide-react';
import { Modal } from './ui';
import api from '../lib/api';
import { date, type CommentImage, type QuoteSource } from '../lib/types';

export const MAX_COMMENT_IMAGES = 10;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp';
let uploadsDisabled = false;
/** The public demo accepts text only; the server enforces it, this keeps the UI honest. */
export function setUploadsDisabled(value: boolean) { uploadsDisabled = value; }
export function imageInputError(file: File) {
  if (uploadsDisabled) return tr("Unggah gambar dinonaktifkan pada demo publik.");
  if (!IMAGE_ACCEPT.split(',').includes(file.type)) return tr("Gunakan PNG, JPEG, atau WebP statis.");
  if (!file.size || file.size > MAX_IMAGE_BYTES)
    return tr("Setiap gambar maksimal 5 MB dan tidak boleh kosong.");
  return null;
}
function imageUrl(ticketId: string, commentId: string | undefined, imageId: string, thumbnail = false) {
  const source = commentId ? `/comments/${encodeURIComponent(commentId)}` : '';
  return `${api.defaults.baseURL}/tickets/${encodeURIComponent(ticketId)}${source}/images/${encodeURIComponent(imageId)}${thumbnail ? '?thumbnail=1' : ''}`;
}
export function QuoteBlock({
  source,
  pending = false,
}: {
  source?: QuoteSource | null;
  pending?: boolean;
}) {
  useLanguage();
  return (
    <blockquote className="comment-quote">
      {source ? (
        <>
          <div className="quote-meta">
            <strong>{source.author.name}</strong>
            <time dateTime={source.createdAt}>{date(source.createdAt, true)}</time>
          </div>
          {source.body && <p>{source.body}</p>}
          {source.imageCount > 0 && (
            <span className="quote-image-count">
              {source.imageCount} {tr(" gambar")}{pending ? tr(" dalam komentar sumber") : ''}
            </span>
          )}
        </>
      ) : (
        <p>{tr("Komentar sumber sudah dihapus atau tidak dapat diakses.")}</p>
      )}
    </blockquote>
  );
}
function ConversationImage({
  image,
  src,
  large = false,
}: {
  image: CommentImage;
  src: string;
  large?: boolean;
}) {
  useLanguage();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  return failed ? (
    <span className="image-unavailable" role="status">
      <ImageOff size={20} aria-hidden="true" />
      <span>{tr("Gambar tidak dapat dimuat.")}</span>
      {large && (
        <button
          type="button"
          className="button secondary small"
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          <RotateCw size={14} aria-hidden="true" /> {tr(" Coba Lagi")}</button>
      )}
    </span>
  ) : (
    <img
      key={`${src}-${attempt}`}
      src={`${src}${attempt ? `${src.includes('?') ? '&' : '?'}retry=${attempt}` : ''}`}
      alt={image.originalName}
      width={image.width}
      height={image.height}
      loading={large ? 'eager' : 'lazy'}
      onError={() => setFailed(true)}
    />
  );
}
export function AttachmentGallery({
  ticketId,
  commentId,
  images,
}: {
  ticketId: string;
  commentId?: string;
  images: CommentImage[];
}) {
  useLanguage();
  const [selected, setSelected] = useState<number | null>(null);
  const show = (index: number) => setSelected((index + images.length) % images.length);
  return (
    <>
      <div
        className={`comment-gallery ${images.length === 1 ? 'single-image' : ''}`}
        role="group"
        aria-label={commentId ? tr("{0} gambar pada balasan", images.length) : tr("{0} gambar pada laporan awal", images.length)}
      >
        {images.map((image, index) => (
          <button
            type="button"
            className="gallery-thumbnail"
            key={image.id}
            aria-label={tr("Buka gambar {0} dari {1}: {2}", index + 1, images.length, image.originalName)}
            onClick={() => show(index)}
          >
            <ConversationImage image={image} src={imageUrl(ticketId, commentId, image.id, true)} />
          </button>
        ))}
      </div>
      {selected !== null && images[selected] && (
        <Modal
          title={tr("Gambar {0} dari {1}", selected + 1, images.length)}
          className="comment-image-dialog"
          onClose={() => setSelected(null)}
          footer={
            <div className="image-dialog-actions">
              <button
                type="button"
                className="button secondary"
                disabled={images.length < 2}
                onClick={() => show(selected - 1)}
              >
                <ChevronLeft size={16} aria-hidden="true" /> {tr(" Sebelumnya")}</button>
              <span role="status">
                {selected + 1} / {images.length}
              </span>
              <button
                type="button"
                className="button secondary"
                disabled={images.length < 2}
                onClick={() => show(selected + 1)}
              >
                {tr("Berikutnya ")}<ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          }
        >
          <div
            className="image-dialog-content"
            role="group"
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault();
                show(selected + (event.key === 'ArrowLeft' ? -1 : 1));
              }
            }}
            tabIndex={0}
            aria-label={tr("Gambar. Gunakan panah kiri atau kanan untuk berpindah.")}
          >
            <ConversationImage
              key={images[selected].id}
              image={images[selected]}
              src={imageUrl(ticketId, commentId, images[selected].id)}
              large
            />
          </div>
          <p className="image-filename">{images[selected].originalName}</p>
        </Modal>
      )}
    </>
  );
}
