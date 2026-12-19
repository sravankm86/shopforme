'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { switchProfile } from '@/lib/actions';
import type { ShellData } from '@/lib/types';
import {
  BagIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  GridIcon,
  InboxIcon,
  PlusIcon,
  ShareIcon,
  SlidersIcon,
  SparklesIcon,
  UploadIcon,
} from './Icons';

interface AppShellProps {
  shell: ShellData;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: '/outfits', label: 'Outfits', Icon: SparklesIcon },
  { href: '/wardrobe', label: 'Wardrobe', Icon: GridIcon },
  { href: '/shopping', label: 'Shop', Icon: BagIcon },
  { href: '/inbox', label: 'Inbox', Icon: InboxIcon },
  { href: '/settings', label: 'Settings', Icon: SlidersIcon },
] as const;

export function AppShell({ shell, title, subtitle, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [showIosTip, setShowIosTip] = useState(false);

  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [stage, setStage] = useState<'watchlist' | 'owned'>('watchlist');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const dismissed = localStorage.getItem('sfm_ios_tip_dismissed') === '1';
    if (isIos && !isStandalone && !dismissed) setShowIosTip(true);
  }, []);

  async function handleIntakeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim() && !text.trim() && !file) {
      setFeedback('Add link, note, or photo');
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      let imageKey: string | undefined;
      if (file) {
        const upRes = await fetch('/api/media/upload-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: file.name,
            contentType: file.type || 'image/jpeg',
            purpose: 'intake',
          }),
        });
        if (upRes.ok) {
          const { uploadUrl, objectKey } = await upRes.json();
          const putRes = await fetch(uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': file.type || 'image/jpeg' },
            body: file,
          });
          if (putRes.ok) imageKey = objectKey;
        }
      }

      const res = await fetch('/api/intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim() || undefined,
          text: text.trim(),
          stage,
          imageKey,
          source: 'pwa',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || 'Could not save');
        return;
      }
      setUrl('');
      setText('');
      setFile(null);
      setIntakeOpen(false);
      router.refresh();
    } catch {
      setFeedback('Network error');
    } finally {
      setSubmitting(false);
    }
  }

  function handleSelectProfile(userId: string) {
    setProfileMenuOpen(false);
    if (userId === shell.activeUser.id) return;
    startTransition(async () => {
      await switchProfile(userId);
      router.refresh();
    });
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-[var(--bg)] text-[var(--ink)]">
      {/* Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[var(--line)] bg-[var(--bg)]/90 px-4 py-3 backdrop-blur-md">
        <div className="min-w-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => setProfileMenuOpen((v) => !v)}
              className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              <span>{shell.activeUser.displayName}</span>
              <ChevronDownIcon size={13} />
            </button>
            {profileMenuOpen && (
              <div className="absolute left-0 top-6 z-40 min-w-[168px] rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.08)]">
                {shell.profiles.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={isPending}
                    onClick={() => handleSelectProfile(p.id)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13px] font-medium transition ${
                      p.id === shell.activeUser.id
                        ? 'bg-[var(--surface)] text-[var(--ink)]'
                        : 'text-[var(--ink-muted)] hover:bg-[var(--surface)]'
                    }`}
                  >
                    <span>{p.displayName}</span>
                    {p.id === shell.activeUser.id && <CheckIcon size={15} />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-baseline gap-2">
            <h1 className="truncate text-[22px] font-semibold leading-tight tracking-[-0.02em]">
              {title}
            </h1>
            {subtitle && (
              <span className="tabular-nums truncate text-[13px] font-normal text-[var(--ink-muted)]">
                {subtitle}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setFeedback(null);
            setIntakeOpen(true);
          }}
          aria-label="Add item"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-sm transition hover:bg-[var(--accent-hover)] active:scale-95"
        >
          <PlusIcon size={20} strokeWidth={2.2} />
        </button>
      </header>

      {/* Minimal iOS install strip */}
      {showIosTip && (
        <div className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-xl bg-[var(--surface)] px-3 py-2 text-[12px] text-[var(--ink-muted)]">
          <span className="flex items-center gap-1.5">
            <ShareIcon size={14} className="shrink-0 text-[var(--ink)]" />
            <span>Add to Home Screen</span>
          </span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => {
              localStorage.setItem('sfm_ios_tip_dismissed', '1');
              setShowIosTip(false);
            }}
            className="rounded-full p-1 hover:bg-[var(--surface-hover)]"
          >
            <CloseIcon size={14} />
          </button>
        </div>
      )}

      <main className="flex-1 px-4 pb-24 pt-4">{children}</main>

      {/* Bottom Tab Bar */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-1/2 z-20 grid w-full max-w-md -translate-x-1/2 grid-cols-5 border-t border-[var(--line)] bg-[var(--bg)]/95 px-1 pb-[calc(env(safe-area-inset-bottom)+0.35rem)] pt-1.5 backdrop-blur-md"
      >
        {NAV_ITEMS.map(({ href, label, Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          const badge = href === '/inbox' ? shell.openQuestionsCount : 0;
          return (
            <Link
              key={href}
              href={href}
              className={`relative flex flex-col items-center justify-center rounded-xl py-1.5 text-[10px] font-semibold tracking-[0.01em] transition ${
                active ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Icon size={22} strokeWidth={active ? 2.1 : 1.75} />
              <span className="mt-1">{label}</span>
              {badge > 0 && (
                <span className="tabular-nums absolute right-3 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9px] font-bold text-white">
                  {badge > 9 ? '9+' : badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Quick Add Sheet */}
      {intakeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[2px]"
          onClick={() => setIntakeOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg)] p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-[0_-6px_24px_rgba(0,0,0,0.12)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[16px] font-semibold tracking-[-0.015em]">Quick Add</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setIntakeOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--surface)]"
              >
                <CloseIcon size={18} />
              </button>
            </div>

            <form onSubmit={handleIntakeSubmit} className="space-y-3">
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
                rows={2}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Note, brand, or size"
                className="w-full resize-none rounded-xl border border-[var(--line-strong)] bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus:border-[var(--ink)]"
              />

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-[var(--line-strong)] px-3.5 py-2.5 text-[13px] text-[var(--ink-muted)] hover:bg-[var(--surface)]">
                <span className="flex items-center gap-2 truncate">
                  <UploadIcon size={16} className="shrink-0" />
                  <span className="truncate">{file ? file.name : 'Upload photo'}</span>
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>

              {feedback && <p className="text-[12px] font-medium text-[var(--caution)]">{feedback}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[var(--accent)] py-3 text-[14px] font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {submitting ? 'Saving…' : 'Save'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
