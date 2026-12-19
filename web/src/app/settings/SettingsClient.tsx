'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { CheckIcon, LogOutIcon, ShareIcon } from '@/components/Icons';
import { switchProfile, updateUserSettings } from '@/lib/actions';
import type { ProfileSummary } from '@/lib/types';

interface Props {
  email: string;
  activeUser: ProfileSummary;
  profiles: ProfileSummary[];
  signOutAction: () => Promise<void>;
}

export function SettingsClient({ email, activeUser, profiles, signOutAction }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [repeatCapOverall, setRepeatCapOverall] = useState(activeUser.repeatCapOverall);
  const [defaultCurrency, setDefaultCurrency] = useState(activeUser.defaultCurrency);
  const [tryonMode, setTryonMode] = useState<'off' | 'ai'>(
    activeUser.tryonMode === 'ai' ? 'ai' : 'off',
  );
  const [homeLocation, setHomeLocation] = useState(activeUser.homeLocation);
  const [saved, setSaved] = useState(false);

  const shortcutEndpoint =
    typeof window !== 'undefined' ? `${window.location.origin}/api/intake` : '/api/intake';

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    startTransition(async () => {
      await updateUserSettings({ repeatCapOverall, defaultCurrency, tryonMode, homeLocation });
      setSaved(true);
    });
  }

  return (
    <div className="divide-y divide-[var(--line)]">
      {/* Profiles */}
      <section className="space-y-3 pb-5">
        <h2 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          Profiles
        </h2>
        <div className="flex flex-wrap gap-2">
          {profiles.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={isPending}
              onClick={() =>
                startTransition(async () => {
                  await switchProfile(p.id);
                  router.refresh();
                })
              }
              className={`rounded-full px-4 py-1.5 text-[13px] font-semibold transition ${
                p.id === activeUser.id
                  ? 'bg-[var(--ink)] text-[var(--bg)]'
                  : 'border border-[var(--line-strong)] text-[var(--ink-muted)]'
              }`}
            >
              {p.displayName}
            </button>
          ))}
        </div>
      </section>

      {/* Defaults */}
      <form onSubmit={handleSave} className="space-y-3.5 py-5">
        <h2 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          Preferences
        </h2>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-[12px] text-[var(--ink-muted)]">
            <span>Repeat cap</span>
            <input
              type="number"
              min={1}
              max={20}
              value={repeatCapOverall}
              onChange={(e) => setRepeatCapOverall(Number(e.target.value))}
              className="tabular-nums w-full rounded-xl border border-[var(--line-strong)] bg-transparent px-3 py-2 text-[14px] text-[var(--ink)]"
            />
          </label>
          <label className="space-y-1 text-[12px] text-[var(--ink-muted)]">
            <span>Currency</span>
            <input
              type="text"
              maxLength={3}
              value={defaultCurrency}
              onChange={(e) => setDefaultCurrency(e.target.value.toUpperCase())}
              className="w-full rounded-xl border border-[var(--line-strong)] bg-transparent px-3 py-2 text-[14px] text-[var(--ink)]"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-[12px] text-[var(--ink-muted)]">
            <span>Try-on</span>
            <select
              value={tryonMode}
              onChange={(e) => setTryonMode(e.target.value === 'ai' ? 'ai' : 'off')}
              className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] px-3 py-2 text-[14px] text-[var(--ink)]"
            >
              <option value="off">Off</option>
              <option value="ai">AI</option>
            </select>
          </label>
          <label className="space-y-1 text-[12px] text-[var(--ink-muted)]">
            <span>Location</span>
            <input
              type="text"
              value={homeLocation}
              onChange={(e) => setHomeLocation(e.target.value)}
              placeholder="City"
              className="w-full rounded-xl border border-[var(--line-strong)] bg-transparent px-3 py-2 text-[14px] text-[var(--ink)]"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--ink)] py-2.5 text-[13px] font-semibold text-[var(--bg)] disabled:opacity-50"
        >
          {saved ? (
            <>
              <CheckIcon size={15} />
              <span>Saved</span>
            </>
          ) : (
            <span>Save</span>
          )}
        </button>
      </form>

      {/* Stats */}
      <section className="grid grid-cols-3 gap-2 py-5 text-center">
        {[
          ['Sizes', activeUser.sizes.length],
          ['Brands', activeUser.brands.length],
          ['Budgets', activeUser.budgetRules.length],
        ].map(([label, count]) => (
          <div key={String(label)} className="rounded-2xl bg-[var(--surface)] py-3">
            <p className="tabular-nums text-[18px] font-semibold">{count}</p>
            <p className="text-[11px] text-[var(--ink-muted)]">{label}</p>
          </div>
        ))}
      </section>

      {/* Shortcut */}
      <section className="space-y-2 py-5">
        <h2 className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          <ShareIcon size={14} />
          <span>iOS Shortcut</span>
        </h2>
        <code className="block overflow-x-auto rounded-xl bg-[var(--surface)] px-3 py-2 text-[11px]">
          POST {shortcutEndpoint}
        </code>
      </section>

      {/* Account */}
      <section className="flex items-center justify-between pt-5 text-[13px]">
        <span className="truncate text-[var(--ink-muted)]">{email}</span>
        <form action={signOutAction}>
          <button
            type="submit"
            className="flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] px-3.5 py-1.5 text-[12px] font-semibold"
          >
            <LogOutIcon size={14} />
            <span>Sign out</span>
          </button>
        </form>
      </section>
    </div>
  );
}
