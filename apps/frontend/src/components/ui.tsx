import { tr, useLanguage } from '../lib/i18n';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  CheckCircle2,
  Circle,
  Clock3,
  Archive,
  AlertCircle,
  Inbox,
  X,
  LoaderCircle,
} from 'lucide-react';
import { Link, useBeforeUnload, useBlocker } from 'react-router-dom';
import type { Priority, Status } from '../lib/types';
import { priorities, statuses } from '../lib/types';
import { getErrorMessage, registerToastErrorHandler } from '../lib/api';

export function notify(message: string, error = false) {
  window.dispatchEvent(new CustomEvent('lapor-toast', { detail: { message, error } }));
}
export function Toasts() {
  useLanguage();
  const [message, setMessage] = useState<{ message: string; error: boolean } | null>(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const receive = (e: Event) => setMessage((e as CustomEvent).detail);
    window.addEventListener('lapor-toast', receive);
    registerToastErrorHandler((message) => notify(message, true));
    return () => window.removeEventListener('lapor-toast', receive);
  }, []);
  useEffect(() => {
    if (message && !message.error && !paused) {
      const timer = window.setTimeout(() => setMessage(null), 7000);
      return () => clearTimeout(timer);
    }
  }, [message, paused]);
  return message ? (
    <div
      className={`toast ${message.error ? 'toast-error' : ''}`}
      role={message.error ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {message.error ? (
        <AlertCircle size={18} aria-hidden="true" />
      ) : (
        <CheckCircle2 size={18} aria-hidden="true" />
      )}
      <span>{tr(message.message)}</span>
      <button
        className="icon-button"
        aria-label={tr("Tutup pemberitahuan")}
        onClick={() => {
          setMessage(null);
          setPaused(false);
        }}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  ) : null;
}
export function Badge({
  value,
  priority = false,
}: {
  value: Status | Priority;
  priority?: boolean;
}) {
  useLanguage();
  const Icon = priority
    ? AlertCircle
    : value === 'RESOLVED'
      ? CheckCircle2
      : value === 'IN_PROGRESS'
        ? Clock3
        : value === 'CLOSED'
          ? Archive
          : Circle;
  return (
    <span className={`badge badge-${value.toLowerCase()}`}>
      <Icon size={12} aria-hidden="true" />
      {priority ? tr(priorities[value as Priority]) : tr(statuses[value as Status])}
    </span>
  );
}
export function Avatar({ name }: { name: string }) {
  useLanguage();
  return (
    <span className="avatar" aria-hidden="true">
      {name
        .split(' ')
        .slice(0, 2)
        .map((s) => s[0])
        .join('')
        .toUpperCase()}
    </span>
  );
}
export function Spinner() {
  useLanguage();
  return <LoaderCircle className="spinner" size={17} aria-hidden="true" />;
}
export function Loading({ label = tr("Memuat data…") }: { label?: string }) {
  useLanguage();
  return (
    <div className="loading" role="status">
      <Spinner />
      {tr(label)}
      <div className="skeleton" />
      <div className="skeleton" />
      <div className="skeleton short" />
    </div>
  );
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  useLanguage();
  return (
    <div className="error-state" role="alert">
      <AlertCircle size={22} aria-hidden="true" />
      <h3>{tr("Data belum dapat ditampilkan")}</h3>
      <p>{getErrorMessage(error)}</p>
      {retry && (
        <button className="button secondary" onClick={retry}>
          {tr("Coba Lagi")}</button>
      )}
    </div>
  );
}
export function Empty({
  title = tr("Belum ada tiket"),
  description = tr("Laporan yang masuk akan tampil di sini."),
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  useLanguage();
  return (
    <div className="empty">
      <span className="empty-icon">
        <Inbox size={25} aria-hidden="true" />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function Field({
  label,
  id,
  error,
  hint,
  reserveFeedback,
  children,
}: {
  label: string;
  id: string;
  error?: string;
  hint?: string;
  reserveFeedback?: boolean;
  children: ReactNode;
}) {
  useLanguage();
  const errorMessage = error ? (
    <p id={`${id}-error`} className="field-error" role={reserveFeedback ? undefined : 'alert'}>
      {tr(error)}
    </p>
  ) : null;
  const hintMessage = !error && hint ? <p id={`${id}-hint`} className="field-hint">{tr(hint)}</p> : null;
  return (
    <div className="field">
      <label htmlFor={id}>{tr(label)}</label>
      {children}
      {reserveFeedback ? (
        <div className="field-feedback">
          <div aria-live="polite" aria-atomic="true">{errorMessage}</div>
          {hintMessage}
        </div>
      ) : errorMessage ?? hintMessage}
    </div>
  );
}
export function PageHeader({
  title,
  description,
  action,
  breadcrumb,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  breadcrumb?: ReactNode;
}) {
  useLanguage();
  useEffect(() => {
    document.title = `${title} | Lapor YA!`;
  }, [title]);
  return (
    <header className="page-header">
      {breadcrumb && (
        <nav className="breadcrumb" aria-label={tr("Jejak navigasi")}>
          {breadcrumb}
        </nav>
      )}
      <div className="page-title">
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {action}
      </div>
    </header>
  );
}
export function ValidationSummary({
  issues,
  attempt,
}: {
  issues: { id: string; label: string; message?: string }[];
  attempt: number;
}) {
  useLanguage();
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const entries = issues.filter((issue) => issue.message);
  const hasErrors = entries.length > 0;
  useEffect(() => {
    if (attempt > 0 && hasErrors) ref.current?.focus();
  }, [attempt, hasErrors]);
  if (!hasErrors) return null;
  return (
    <div ref={ref} className="validation-summary" tabIndex={-1} role="alert" aria-labelledby={id}>
      <p id={id}>
        <strong>{tr("Periksa kembali isian berikut")}</strong>
      </p>
      <ul>
        {entries.map((issue) => (
          <li key={issue.id}>
            <a
              href={`#${issue.id}`}
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(issue.id)?.focus();
              }}
            >
              {tr(issue.label)}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
export const NewTicketLink = () => (
  <Link className="button primary" to="/tickets/new">
    <span aria-hidden="true">+</span> {tr(" Buat Tiket")}</Link>
);
let modalCount = 0;
let previousBodyOverflow = '';
export function Modal({
  title,
  children,
  onClose,
  className = '',
  footer,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
  footer?: ReactNode;
}) {
  useLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const trigger = document.activeElement;
    if (modalCount === 0) previousBodyOverflow = document.body.style.overflow;
    modalCount++;
    document.body.style.overflow = 'hidden';
    if (!ref.current?.open) ref.current?.showModal();
    const el = ref.current;
    return () => {
      el?.close();
      modalCount--;
      if (modalCount === 0) document.body.style.overflow = previousBodyOverflow;
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${footer ? 'dialog-fixed-layout' : ''} ${className}`}
      aria-labelledby={id}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const controls = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((element) => element.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (!first) {
          event.preventDefault();
          event.currentTarget.focus();
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
          onClose();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-title">
        <h2 id={id}>{title}</h2>
        <button type="button" className="icon-button" aria-label={tr("Tutup dialog")} onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {footer ? (
        <>
          <div className="dialog-scroll">{children}</div>
          <div className="dialog-footer">{footer}</div>
        </>
      ) : (
        children
      )}
    </dialog>
  );
}
type ConfirmationOptions = { title?: string; confirmLabel?: string };
type ConfirmationRequest = ConfirmationOptions & {
  message: string;
  resolve: (accepted: boolean) => void;
};
const ConfirmationContext = createContext<
  (message: string, options?: ConfirmationOptions) => Promise<boolean>
>(async () => false);
export const useConfirm = () => useContext(ConfirmationContext);

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  useLanguage();
  const [request, setRequest] = useState<ConfirmationRequest | null>(null);
  const pending = useRef<ConfirmationRequest | null>(null);
  const confirm = useCallback((message: string, options?: ConfirmationOptions) => {
    if (pending.current) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const next = { message, ...options, resolve };
      pending.current = next;
      setRequest(next);
    });
  }, []);
  const finish = (accepted: boolean) => {
    const current = pending.current;
    pending.current = null;
    setRequest(null);
    current?.resolve(accepted);
  };
  useEffect(() => () => pending.current?.resolve(false), []);
  return (
    <ConfirmationContext.Provider value={confirm}>
      {children}
      {request && (
        <Modal
          title={request.title ?? tr("Konfirmasi")}
          className="confirmation-dialog"
          onClose={() => finish(false)}
          footer={
            <div className="form-actions">
              <button className="button secondary" onClick={() => finish(false)}>
                {tr("Batal")}</button>
              <button className="button primary" onClick={() => finish(true)}>
                {request.confirmLabel ?? tr("Lanjutkan")}
              </button>
            </div>
          }
        >
          <p>{request.message}</p>
        </Modal>
      )}
    </ConfirmationContext.Provider>
  );
}
export function SuccessNotice({
  title,
  children,
  action,
  onDismiss,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
}) {
  useLanguage();
  return (
    <div className="success-notice" role="status">
      <CheckCircle2 size={22} aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{children}</p>
        {action}
      </div>
      {onDismiss && (
        <button
          type="button"
          className="icon-button"
          aria-label={tr("Tutup konfirmasi")}
          onClick={onDismiss}
        >
          <X size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
export function useUnsaved(dirty: boolean) {
  const blocker = useBlocker(dirty);
  const confirm = useConfirm();
  useEffect(() => {
    if (blocker.state === 'blocked') {
      let active = true;
      void confirm(tr("Perubahan Anda belum tersimpan. Tetap tinggalkan halaman ini?"), {
        title: tr("Tinggalkan halaman?"),
        confirmLabel: tr("Tinggalkan Halaman"),
      }).then((accepted) => {
        if (!active) return;
        if (accepted) blocker.proceed();
        else blocker.reset();
      });
      return () => {
        active = false;
      };
    }
  }, [blocker.state, blocker.proceed, blocker.reset, confirm]);
  useBeforeUnload((event) => {
    if (dirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
}
