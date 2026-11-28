import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Reply } from 'lucide-react';
import { tr, useLanguage } from '../lib/i18n';
import type { useTicketConversation } from '../lib/ticket-conversation';
import { date, roles, type QuoteSource } from '../lib/types';
import { AttachmentGallery, QuoteBlock } from './comment-media';
import { CommentComposer } from './comment-composer';
import { Avatar, Empty, ErrorState, Loading } from './ui';

export function TicketConversation({ ticketId, comments, onDirty, inThread = false, intro }: {
  ticketId: string;
  comments: ReturnType<typeof useTicketConversation>;
  onDirty: (dirty: boolean) => void;
  inThread?: boolean;
  intro?: ReactNode;
}) {
  useLanguage();
  const [quote, setQuote] = useState<QuoteSource | null>(null);
  const [commentSending, setCommentSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const conversation = (comments.data?.pages.flat() ?? []).sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
  const latestId = conversation[conversation.length - 1]?.id;
  useLayoutEffect(() => {
    if (inThread && latestId && follow.current && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [inThread, latestId]);
  return (
    <>
      <div className={inThread ? "comment-list chat-ticket-stream" : "comment-list"} ref={listRef}
          tabIndex={inThread ? 0 : undefined} aria-label={inThread ? tr("Riwayat pesan") : undefined}
          role={inThread ? 'region' : undefined} onScroll={inThread ? ({ currentTarget: area }) => {
            follow.current = area.scrollHeight - area.clientHeight - area.scrollTop < 48;
          } : undefined}>
        {intro}
        {comments.hasNextPage && <button className="text-button" disabled={comments.isFetchingNextPage} onClick={() => void comments.fetchNextPage()}>
          {comments.isFetchingNextPage ? tr("Memuat…") : tr("Muat balasan sebelumnya")}
        </button>}
        {comments.isPending ? (
          <Loading label={tr("Memuat percakapan…")} />
        ) : comments.isError ? (
          <ErrorState
            error={tr(comments.error)}
            retry={() => {
              void comments.refetch();
            }}
          />
        ) : conversation.length ? (
          conversation.map((c) => (
            <article className="comment" key={c.id} id={`comment-${c.id}`}>
              <Avatar name={c.author.name} />
              <div>
                <header>
                  <strong>{c.author.name}</strong>
                  <span>{tr(roles[c.author.role])}</span>
                  <time dateTime={c.createdAt}>{date(c.createdAt, true)}</time>
                </header>
                {c.hasQuote && <QuoteBlock source={c.quotedComment} />}
                {c.body && <p>{c.body}</p>}
                {!!c.attachments?.length && (
                  <AttachmentGallery ticketId={ticketId} commentId={c.id} images={c.attachments} />
                )}
                <button
                  type="button"
                  className="button small quote-reply-button"
                  disabled={commentSending}
                  aria-label={tr("Kutip balasan {0} pada {1}", c.author.name, date(c.createdAt, true))}
                  onClick={() =>
                    setQuote({
                      id: c.id,
                      body: c.body,
                      author: c.author,
                      createdAt: c.createdAt,
                      imageCount: c.attachments?.length ?? 0,
                    })
                  }
                >
                  <Reply size={14} aria-hidden="true" /> {tr(" Kutip Balasan")}</button>
              </div>
            </article>
          ))
        ) : (
          <Empty
            title={tr("Belum ada percakapan")}
            description={tr("Tambahkan informasi atau tanyakan perkembangan melalui balasan.")}
          />
        )}
      </div>
      <CommentComposer
        key={ticketId}
        ticketId={ticketId}
        onDirty={onDirty}
        quote={quote}
        onClearQuote={() => setQuote(null)}
        onSending={setCommentSending}
        inlineFeedbackOnly={inThread}
      />
    </>
  );
}
