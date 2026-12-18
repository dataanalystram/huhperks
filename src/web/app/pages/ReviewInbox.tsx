import { useId, useRef, useState, type FormEvent } from 'react';
import { api } from '../../lib/api';
import { ago, Status, useSaver } from '../ui';
import './review-inbox.css';

export type ReviewRow = {
  id: string;
  rating: number;
  comment: string | null;
  reply_text: string | null;
  created_at: number;
  first_name: string | null;
};

const PAGE_SIZE = 5;
const REPLY_LIMIT = 300;

export const reviewNeedsAnswer = (review: ReviewRow) => !review.reply_text && (review.rating <= 3 || Boolean(review.comment));

export function ReviewInbox({ tid, reviews, loading, error, onSaved }: {
  tid: string;
  reviews: ReviewRow[];
  loading: boolean;
  error: string | null;
  onSaved: (id: string, text: string) => void;
}) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [filter, setFilter] = useState<'answer' | 'all'>('all');
  const [page, setPage] = useState(0);
  const [notice, setNotice] = useState('');
  const pending = reviews.filter(reviewNeedsAnswer);
  const shown = filter === 'answer' ? pending : reviews;
  const pages = Math.ceil(shown.length / PAGE_SIZE);
  const index = Math.min(page, Math.max(0, pages - 1));
  const select = (next: typeof filter) => { setFilter(next); setPage(0); setNotice(''); };
  return (
    <section className="k-tile k-span-7 hp-review-inbox" aria-labelledby={titleId} aria-busy={loading}>
      <h2 className="k-tile-label" id={titleId} ref={heading} tabIndex={-1}>Private feedback</h2>
      <p className="k-help">Replies are saved here. They are not sent to customers or posted to Google.</p>
      <div className="k-chips" role="group" aria-label="Which reviews to show">
        <button type="button" className="k-chip" aria-pressed={filter === 'answer'} onClick={() => select('answer')}>To answer<b>{pending.length}</b></button>
        <button type="button" className="k-chip" aria-pressed={filter === 'all'} onClick={() => select('all')}>All<b>{reviews.length}</b></button>
      </div>
      {reviews.length >= 100 && <p className="k-help">Showing up to the 100 most recent reviews.</p>}
      {error && <Status text={error} error />}
      {loading && !reviews.length && <p className="k-help">Loading feedback…</p>}
      {!loading && !error && !shown.length && <p className="k-empty">{filter === 'answer' ? 'Nothing to answer. Reviews of three stars or less, and reviews with comments, land here.' : 'No reviews yet. Customers can rate a visit from their card.'}</p>}
      {shown.slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE).map(review =>
        <ReviewEntry key={review.id} tid={tid} review={review} onSaved={(id, text) => {
          onSaved(id, text);
          setNotice('Reply saved. Nothing was sent.');
          if (filter === 'answer') heading.current?.focus();
        }} />)}
      {pages > 1 && <nav className="k-actions" aria-label="Review pages">
        <button type="button" className="k-btn" onClick={() => setPage(index - 1)} disabled={index === 0}>Previous</button>
        <span className="k-help" aria-live="polite">Page {index + 1} of {pages}</span>
        <button type="button" className="k-btn" onClick={() => setPage(index + 1)} disabled={index + 1 === pages}>Next</button>
      </nav>}
      <Status text={notice || null} />
    </section>
  );
}

function ReviewEntry({ tid, review, onSaved }: { tid: string; review: ReviewRow; onSaved: (id: string, text: string) => void }) {
  const id = useId();
  const action = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const pending = useRef(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const saver = useSaver();
  const text = draft.trim();
  const name = review.first_name || 'Customer';
  const restoreFocus = () => { requestAnimationFrame(() => action.current?.focus()); };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!text || text === review.reply_text || pending.current) return;
    pending.current = true;
    try {
      if (await saver.run(() => api('POST', `/api/t/${tid}/feedback/${encodeURIComponent(review.id)}/reply`, { text }), 'Reply saved.')) {
        setEditing(false);
        onSaved(review.id, text);
        restoreFocus();
      }
    } finally { pending.current = false; }
  };
  return (
    <article className="k-subtile hp-review-entry" aria-labelledby={id + '-name'}>
      <div className="k-actions hp-review-entry-head">
        <strong id={id + '-name'}>{name}</strong>
        <span role="img" aria-label={`${review.rating} out of 5 stars`}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span>
        <span className="k-help">{ago(review.created_at)}</span>
      </div>
      <p>{review.comment || 'No words, just the stars.'}</p>
      {review.reply_text && <p className="k-banner k-banner--info">You answered: {review.reply_text}</p>}
      {!editing ? <button type="button" ref={action} className="k-btn hp-review-edit" onClick={() => {
        setDraft(review.reply_text ?? ''); saver.setStatus(null); setEditing(true);
        requestAnimationFrame(() => input.current?.focus());
      }}>{review.reply_text ? 'Edit reply' : 'Answer'}</button> :
        <form className="hp-review-composer" onSubmit={(e) => void submit(e)}>
          <label htmlFor={id + '-reply'}>Reply to {name}</label>
          <textarea ref={input} id={id + '-reply'} className="k-textarea" rows={3} maxLength={REPLY_LIMIT} required
            disabled={saver.busy} value={draft} aria-describedby={id + '-count'} onChange={e => setDraft(e.target.value)} />
          <span className="k-help" id={id + '-count'}>{draft.length} / {REPLY_LIMIT} characters</span>
          <div className="k-actions">
            <button type="submit" className="k-btn k-btn--dark" disabled={!text || text === review.reply_text || saver.busy}>{saver.busy ? 'Saving…' : 'Save reply'}</button>
            <button type="button" className="k-btn" disabled={saver.busy} onClick={() => { setEditing(false); restoreFocus(); }}>Cancel</button>
          </div>
          <Status text={saver.status?.text ?? null} error={saver.status?.error} />
        </form>}
    </article>
  );
}
