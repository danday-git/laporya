import { useId, useState, type Ref } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, ChevronLeft, Hash, LogOut, Pencil, Trash2, UserRoundCog, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar, ErrorState, Field, Loading, Modal, Spinner, notify, useConfirm } from './ui';
import api, { getErrorMessage } from '../lib/api';
import { refreshChat, type ChatThread } from '../lib/chat';
import { tr } from '../lib/i18n';
import { read, write } from '../lib/service';
import { date, type Directory } from '../lib/types';

type Change = {
  url: string;
  method: 'patch' | 'post' | 'delete';
  body?: unknown;
  feedback: string;
  after?: () => void;
};

export function ChatThreadHeader({ thread, viewer, name, titleRef, unavailable, onExit }: {
  thread: ChatThread; viewer: string; name: string; titleRef: Ref<HTMLHeadingElement>; unavailable: boolean;
  onExit: (view: 'archived' | 'deleted' | 'all') => void;
}) {
  const client = useQueryClient();
  const confirm = useConfirm();
  const owner = thread.ownerId === viewer;
  const path = '/chat/' + thread.id;
  const memberPanel = useId();
  const [showMembers, setShowMembers] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(thread.title ?? '');
  const [invitee, setInvitee] = useState('');
  const [success, setSuccess] = useState('');
  const change = useMutation({
    mutationFn: async ({ url, method, body }: Change) => {
      if (method === 'delete') await api.delete(url);
      else await write(url, body, method);
    },
    onMutate: () => setSuccess(''),
    onSuccess: async (_, { feedback, after }) => {
      await refreshChat(client, viewer);
      if (after) notify(feedback);
      else setSuccess(feedback);
      after?.();
    },
  });
  const directory = useQuery({
    queryKey: ['directory'],
    queryFn: ({ signal }) => read<Directory>('/directory', signal),
    enabled: owner && showMembers && !unavailable,
  });
  const options = directory.data?.users.filter((person) => !thread.members.some(({ id }) => person.id === id)) ?? [];
  const pending = change.isPending;
  const newTitle = title.trim();

  async function confirmChange(message: string, label: string, action: Change) {
    if (!pending && await confirm(message, { confirmLabel: label })) change.mutate(action);
  }

  function archive() {
    change.mutate({
      url: path + '/archive', method: 'patch', body: { archived: !thread.archivedAt },
      feedback: tr(thread.archivedAt ? 'Percakapan dikembalikan ke daftar aktif.' : 'Percakapan diarsipkan untuk Anda.'),
      after: () => onExit(thread.archivedAt ? 'all' : 'archived'),
    });
  }

  const archiveLabel = tr(thread.archivedAt ? 'Keluarkan dari arsip' : 'Arsipkan percakapan');
  const deleteLabel = tr('Hapus grup chat');
  const leaveLabel = tr('Keluar dari grup');
  const ArchiveIcon = thread.archivedAt ? ArchiveRestore : Archive;
  return <>
    <header className="chat-thread-header">
      <Link className="chat-back icon-button" to="/chat" aria-label={tr('Kembali ke daftar chat')}><ChevronLeft size={20} aria-hidden="true" /></Link>
      {thread.title ? <span className="chat-channel-avatar"><Hash size={18} aria-hidden="true" /></span> : <Avatar name={name} />}
      <div className="chat-thread-identity">
        <div className="chat-thread-title">
          <h2 ref={titleRef} tabIndex={-1}>{name}</h2>
          <span className="chat-kind">{tr(thread.title ? 'Grup' : 'Pesan pribadi')}</span>
        </div>
        {thread.title && <p>{tr('{0} anggota', thread.members.length)}</p>}
        {thread.archivedAt && <p>{tr('Diarsipkan')}</p>}
      </div>
      {thread.title ? <div className="chat-header-controls">
        <div className="chat-avatar-stack" aria-hidden="true">
          {thread.members.slice(0, 3).map((member) => <Avatar key={member.id} name={member.name} />)}
          {thread.members.length > 3 && <span className="avatar">+{thread.members.length - 3}</span>}
        </div>
        <button type="button" className="button secondary chat-control" disabled={unavailable}
          aria-expanded={showMembers} aria-controls={memberPanel} onClick={() => setShowMembers(!showMembers)}>{tr('Anggota')}</button>
        {owner && <>
          <button type="button" className="icon-button chat-control" aria-label={tr('Edit grup')} title={tr('Edit grup')} disabled={unavailable || pending}
            onClick={() => { change.reset(); setTitle(thread.title ?? ''); setEditing(true); }}><Pencil size={15} aria-hidden="true" /></button>
          <button type="button" className="icon-button chat-control" aria-label={deleteLabel} title={deleteLabel} disabled={unavailable || pending}
            onClick={() => void confirmChange(tr('Grup akan hilang dari daftar semua anggota. Anda dapat memulihkannya dalam 30 hari.'), deleteLabel, {
              url: path, method: 'delete', feedback: tr('Grup dihapus.'), after: () => onExit('deleted'),
            })}><Trash2 size={15} aria-hidden="true" /></button>
        </>}
      </div> : <>
        <button type="button" className="icon-button chat-control" aria-label={archiveLabel} title={archiveLabel}
          onClick={archive} disabled={unavailable || pending}><ArchiveIcon size={15} aria-hidden="true" /></button>
        <button type="button" className="icon-button chat-control chat-danger" aria-label={tr('Hapus chat')} title={tr('Hapus chat')}
          disabled={unavailable || pending}
          onClick={() => void confirmChange(tr('Chat pribadi dihapus dari daftar Anda. Peserta lain tetap dapat melihat riwayatnya.'), tr('Hapus chat'), {
            url: path + '/direct', method: 'delete', feedback: tr('Chat dihapus dari daftar Anda.'), after: () => onExit('all'),
          })}><Trash2 size={15} aria-hidden="true" /></button>
      </>}
    </header>
    {!unavailable && !editing && change.isError && <p className="inline-error chat-header-feedback" role="alert">{getErrorMessage(change.error)}</p>}
    {!unavailable && success && <p className="chat-management-success chat-header-feedback" role="status">{success}</p>}
    {thread.title && <section id={memberPanel} className="chat-members-bar" aria-label={tr('Anggota')} hidden={!showMembers || unavailable}>
      <div className="chat-members-row">
        <ul className="chat-management-members">
          {thread.members.map((member) => <li key={member.id}>
            <Avatar name={member.name} />
            <span>{member.name}</span>
            {member.id === thread.ownerId && <small>{tr('Pemilik grup')}</small>}
            {!member.isActive && <small>{tr('Akun tidak aktif')}</small>}
            {owner && member.id !== viewer && <div className="chat-management-actions">
              {member.isActive && <button type="button" className="chat-chip-button" disabled={pending}
                aria-label={tr('Jadikan {0} pemilik grup', member.name)} title={tr('Jadikan {0} pemilik grup', member.name)}
                onClick={() => void confirmChange(tr('{0} akan mengelola grup ini. Anda tetap menjadi anggota.', member.name), tr('Pindahkan kepemilikan'), {
                  url: path + '/owner', method: 'patch', body: { user_id: member.id }, feedback: tr('Kepemilikan grup dipindahkan.'),
                })}><UserRoundCog size={14} aria-hidden="true" /></button>}
              <button type="button" className="chat-chip-button" disabled={pending}
                aria-label={tr('Keluarkan {0}', member.name)} title={tr('Keluarkan {0}', member.name)}
                onClick={() => void confirmChange(tr('{0} akan kehilangan akses ke percakapan grup.', member.name), tr('Keluarkan anggota'), {
                  url: path + '/members/' + member.id, method: 'delete', feedback: tr('Anggota dikeluarkan.'),
                })}><X size={14} aria-hidden="true" /></button>
            </div>}
          </li>)}
        </ul>
        {owner && (thread.members.length >= 20 ? <p className="muted">{tr('Grup sudah memiliki 20 anggota.')}</p> :
          directory.isPending ? <Loading label={tr('Memuat pengguna…')} /> : directory.isError ? (
            <ErrorState error={directory.error} retry={() => void directory.refetch()} />
          ) : <form className="chat-management-form" onSubmit={(event) => {
            event.preventDefault();
            if (!invitee || pending) return;
            change.mutate({ url: path + '/members', method: 'post', body: { user_id: invitee }, feedback: tr('Anggota ditambahkan.') },
              { onSuccess: () => setInvitee('') });
          }}>
              <select aria-label={tr('Anggota baru')} value={invitee} onChange={(event) => setInvitee(event.target.value)} disabled={pending || !options.length}>
                <option value="">{tr(options.length ? 'Pilih pengguna' : 'Tidak ada pengguna lain')}</option>
                {options.map(({ id, name: userName }) => <option key={id} value={id}>{userName}</option>)}
              </select>
            <button className="button secondary chat-control" disabled={pending || !invitee}>{tr('Tambah anggota')}</button>
          </form>)}
      </div>
      <div className="chat-management-actions">
        <button className="button secondary chat-control" type="button" disabled={pending} onClick={archive}><ArchiveIcon size={14} aria-hidden="true" />{archiveLabel}</button>
        {!thread.title && <button className="button secondary chat-control chat-danger" type="button" disabled={pending}
          onClick={() => void confirmChange(tr('Chat pribadi dihapus dari daftar Anda. Peserta lain tetap dapat melihat riwayatnya.'), tr('Hapus chat'), {
            url: path + '/direct', method: 'delete', feedback: tr('Chat dihapus dari daftar Anda.'), after: () => onExit('all'),
          })}><Trash2 size={14} aria-hidden="true" />{tr('Hapus chat')}</button>}
        {!owner && thread.title && <button className="button secondary chat-control" type="button" disabled={pending}
          onClick={() => void confirmChange(tr('Anda akan kehilangan akses ke riwayat grup. Anggota lain tetap bisa memakai grup ini.'), leaveLabel, {
            url: path + '/leave', method: 'post', feedback: tr('Anda sudah keluar dari grup.'), after: () => onExit('all'),
          })}><LogOut size={14} aria-hidden="true" />{leaveLabel}</button>}
        {owner && <small className="muted">{tr('Pindahkan kepemilikan ke anggota lain jika Anda ingin keluar dari grup.')}</small>}
      </div>
    </section>}
    {editing && !unavailable && <Modal title={tr('Edit grup')} onClose={() => { if (!pending) setEditing(false); }}
      footer={<div className="form-actions">
        <button type="button" className="button secondary" disabled={pending} onClick={() => setEditing(false)}>{tr('Batal')}</button>
        <button type="submit" form="chat-rename-group" className="button primary" disabled={pending || newTitle.length < 2 || newTitle === thread.title}>
          {pending && <Spinner />}{tr('Simpan nama')}
        </button>
      </div>}>
      <form id="chat-rename-group" onSubmit={(event) => {
        event.preventDefault();
        if (pending || newTitle.length < 2 || newTitle === thread.title) return;
        change.mutate({ url: path + '/group', method: 'patch', body: { title: newTitle }, feedback: tr('Nama grup diperbarui.') },
          { onSuccess: () => setEditing(false) });
      }}>
        <Field id="manage-group-title" label={tr('Nama grup chat')}>
          <input id="manage-group-title" autoFocus value={title} onChange={(event) => setTitle(event.target.value)} minLength={2} maxLength={80} required disabled={pending} />
        </Field>
        {change.isError && <p className="inline-error" role="alert">{getErrorMessage(change.error)}</p>}
      </form>
    </Modal>}
  </>;
}

export function RestoreChatGroup({ thread, viewer, onRestore }: {
  thread: ChatThread; viewer: string; onRestore: () => void;
}) {
  const client = useQueryClient();
  const restore = useMutation({
    mutationFn: () => write('/chat/' + thread.id + '/restore', undefined),
    onSuccess: async () => {
      await refreshChat(client, viewer);
      notify(tr('Grup dipulihkan.'));
      onRestore();
    },
  });
  return <div className="chat-restore">
    <h2>{thread.title}</h2>
    <p>{thread.restoreUntil && tr('Grup ini dapat dipulihkan hingga {0}.', date(thread.restoreUntil, true))}</p>
    {restore.isError && <p role="alert" className="inline-error">{getErrorMessage(restore.error)}</p>}
    <button type="button" className="button primary" disabled={restore.isPending} onClick={() => restore.mutate()}>
      {restore.isPending && <Spinner />}{tr('Pulihkan grup')}
    </button>
  </div>;
}
