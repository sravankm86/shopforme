'use client';

import { useState, useTransition } from 'react';
import { CheckIcon, CloseIcon, InboxIcon, SendIcon } from '@/components/Icons';
import { answerQuestion, dismissQuestion } from '@/lib/actions';
import type { ActivityDTO } from '@/lib/types';

interface Props {
  questions: ActivityDTO[];
}

export function InboxClient({ questions }: Props) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();

  const open = questions.filter((q) => q.status === 'open');
  const history = questions.filter((q) => q.status !== 'open');

  function handleAnswer(id: string) {
    const val = (drafts[id] ?? '').trim();
    if (!val) return;
    startTransition(async () => {
      await answerQuestion(id, val);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    });
  }

  return (
    <div className="space-y-6">
      {open.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-14 text-[var(--ink-muted)]">
          <InboxIcon size={28} strokeWidth={1.5} />
          <p className="text-[13px] font-medium">All caught up</p>
        </div>
      ) : (
        <div className="space-y-4">
          {open.map((q) => (
            <article
              key={q.id}
              className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)]/50 p-4"
            >
              <div className="space-y-1">
                <h2 className="text-[14px] font-semibold tracking-[-0.01em]">
                  {q.title || 'Confirm'}
                </h2>
                <p className="text-[13px] text-[var(--ink-muted)]">{q.body}</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={drafts[q.id] ?? ''}
                  onChange={(e) => setDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Reply"
                  className="min-w-0 flex-1 rounded-full border border-[var(--line-strong)] bg-[var(--bg)] px-3.5 py-2 text-[14px] outline-none focus:border-[var(--ink)]"
                />
                <button
                  type="button"
                  aria-label="Send"
                  disabled={isPending || !(drafts[q.id] ?? '').trim()}
                  onClick={() => handleAnswer(q.id)}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white disabled:opacity-40"
                >
                  <SendIcon size={16} />
                </button>
                <button
                  type="button"
                  aria-label="Dismiss"
                  disabled={isPending}
                  onClick={() => startTransition(() => dismissQuestion(q.id))}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--line-strong)] text-[var(--ink-muted)]"
                >
                  <CloseIcon size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {history.length > 0 && (
        <section className="space-y-1">
          <h3 className="pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            Recent
          </h3>
          <div className="divide-y divide-[var(--line)]">
            {history.map((q) => (
              <div key={q.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium">{q.title || 'Question'}</p>
                  {q.answerText && (
                    <p className="truncate text-[12px] text-[var(--ink-muted)]">{q.answerText}</p>
                  )}
                </div>
                <span className="shrink-0 text-[var(--ink-muted)]">
                  {q.status === 'answered' ? <CheckIcon size={15} /> : <CloseIcon size={15} />}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
