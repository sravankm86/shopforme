'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

interface Props {
  initialUrl: string;
  initialText: string;
}

export function IntakeClient({ initialUrl, initialText }: Props) {
  const router = useRouter();
  const [url, setUrl] = useState(initialUrl);
  const [text, setText] = useState(initialText);
  const [stage, setStage] = useState<'watchlist' | 'owned'>('watchlist');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim() || undefined,
          text: text.trim(),
          stage,
          source: 'share_target',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not save');
        return;
      }
      setDone(true);
      setTimeout(() => router.push('/shopping'), 800);
    } catch {
      setError('Network error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      <div className="grid grid-cols-2 gap-1 rounded-full bg-[var(--surface)] p-1 text-[13px] font-semibold">
        {(['watchlist', 'owned'] as const).map((opt) => (
          <button
            key={opt}
            type="button"
            onClick={() => setStage(opt)}
            className={`rounded-full py-2 transition ${
              stage === opt
                ? 'bg-[var(--bg)] text-[var(--ink)] shadow-sm'
                : 'text-[var(--ink-muted)]'
            }`}
          >
            {opt === 'watchlist' ? 'Watchlist' : 'Wardrobe'}
          </button>
        ))}
      </div>

      <input
        type="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="Paste link"
        className="w-full rounded-xl border border-[var(--line-strong)] bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus:border-[var(--ink)]"
      />
      <textarea
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Note"
        className="w-full resize-none rounded-xl border border-[var(--line-strong)] bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus:border-[var(--ink)]"
      />

      {error && <p className="text-[12px] font-medium text-[var(--caution)]">{error}</p>}
      {done && <p className="text-[12px] font-medium text-[var(--positive)]">Saved</p>}

      <button
        type="submit"
        disabled={submitting || done}
        className="w-full rounded-xl bg-[var(--accent)] py-3 text-[14px] font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
      >
        {submitting ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}
