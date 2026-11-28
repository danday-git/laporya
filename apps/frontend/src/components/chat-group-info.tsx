import { useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CalendarDays, Megaphone, Pin } from 'lucide-react';
import { getErrorMessage } from '../lib/api';
import type { ChatGroupInfo } from '../lib/chat';
import { tr } from '../lib/i18n';
import { write } from '../lib/service';
import { ErrorState, Field, Modal, Spinner } from './ui';

export function ChatGroupTools({ threadId, info, owner, error, retry, openCalendar, refresh }: {
  threadId: string; info?: ChatGroupInfo; owner: boolean;
  error: unknown; retry: () => void; openCalendar: () => void; refresh: () => Promise<unknown>;
}) {
  const id = useId();
  const [dialog, setDialog] = useState<'announcement' | 'pin' | null>(null);
  const [draft, setDraft] = useState('');
  const save = useMutation({
    mutationFn: () => write('/chat/' + threadId + '/announcement', { announcement: draft.trim() }, 'patch'),
    onSuccess: async () => { await refresh(); setDialog(null); },
  });
  return <>
    <div className="chat-group-tools">
      <button className="button secondary chat-control" type="button" onClick={openCalendar}>
        <CalendarDays size={15} aria-hidden="true" /> {tr('Kalender')}
      </button>
      {(owner || info?.announcement) && <button className="button secondary chat-control" type="button" disabled={!info} onClick={() => {
        save.reset();
        setDraft(info?.announcement ?? '');
        setDialog('announcement');
      }}><Megaphone size={15} aria-hidden="true" /> {tr('Pengumuman')}</button>}
      {info?.pinnedMessage && <button className="button secondary chat-control chat-group-pin" type="button" onClick={() => setDialog('pin')}>
        <Pin size={15} aria-hidden="true" /><span>{tr('Pesan tersemat')}</span>
        <span className="muted chat-group-preview">{info.pinnedMessage.body}</span>
      </button>}
      {info?.announcement && <p className="chat-group-announcement">{info.announcement}</p>}
    </div>
    {!!error && !info && <ErrorState error={error} retry={retry} />}
    {dialog === 'announcement' && <Modal title={tr('Pengumuman grup')} onClose={() => { if (!save.isPending) setDialog(null); }}
      footer={<div className="form-actions">
        <button type="button" className="button secondary" disabled={save.isPending} onClick={() => setDialog(null)}>{tr(owner ? 'Batal' : 'Tutup')}</button>
        {owner && <button type="submit" form={id} className="button primary" disabled={save.isPending || draft.trim() === info?.announcement}>
          {save.isPending && <Spinner />}{tr('Simpan pengumuman')}
        </button>}
      </div>}>
      {owner ? <form id={id} onSubmit={(event) => {
        event.preventDefault();
        if (!save.isPending && draft.trim() !== info?.announcement) save.mutate();
      }}>
        <Field id={id + '-message'} label={tr('Isi pengumuman')} hint={tr('Kosongkan untuk menghapus pengumuman.')}>
          <textarea id={id + '-message'} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={1500} rows={5} readOnly={save.isPending} autoFocus />
        </Field>
        {save.isError && <p className="inline-error" role="alert">{getErrorMessage(save.error)}</p>}
      </form> : <p className="chat-group-full-text">{info?.announcement}</p>}
    </Modal>}
    {dialog === 'pin' && <Modal title={tr('Pesan tersemat')} onClose={() => setDialog(null)}
      footer={<button type="button" className="button secondary" onClick={() => setDialog(null)}>{tr('Tutup')}</button>}>
      {info?.pinnedMessage && <div>
        <strong>{info.pinnedMessage.author.name}</strong>
        <p className="chat-group-full-text">{info.pinnedMessage.body}</p>
      </div>}
    </Modal>}
  </>;
}
