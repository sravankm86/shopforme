'use client';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { PULL_THRESHOLD_PX, pullProgress } from '../lib/load-savers';

/**
 * Jan 1 (his words): "let's implement a pull down to update the page as a way for me to check for any updates".
 * Pulling down at the top of a tab shows a small ring that fills as the finger travels, and letting go past the
 * mark reloads. The page itself never moves: the ring floats over the top of the list, so nothing jumps.
 */
export function PullRefresh({ target, onRefresh, disabled }: { target: RefObject<HTMLElement | null>; onRefresh: () => Promise<unknown>; disabled?: boolean }) {
  const [pull, setPull] = useState(0), [busy, setBusy] = useState(false), [top, setTop] = useState(0);
  const start = useRef<number | null>(null), dy = useRef(0), live = useRef({ busy, disabled, onRefresh });
  live.current = { busy, disabled, onRefresh };
  // The list's element can appear after the first render (it waits for the wardrobe), so bind whenever it changes.
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => { if (target.current !== el) setEl(target.current); });
  useEffect(() => {
    if (!el) return;
    const down = (e: TouchEvent) => {
      if (live.current.busy || live.current.disabled || e.touches.length !== 1 || el.scrollTop > 0) { start.current = null; return; }
      start.current = e.touches[0].clientY; dy.current = 0; setTop(el.getBoundingClientRect().top);
    };
    const move = (e: TouchEvent) => {
      if (start.current === null) return;
      if (el.scrollTop > 0) { start.current = null; setPull(0); return; }
      dy.current = Math.max(0, (e.touches[0].clientY - start.current) * 0.6);
      setPull(dy.current);
    };
    const up = () => {
      if (start.current === null) return;
      start.current = null;
      const go = dy.current >= PULL_THRESHOLD_PX;
      dy.current = 0; setPull(0);
      if (!go) return;
      setBusy(true);
      const began = Date.now();
      void live.current.onRefresh().catch(() => undefined).finally(() => {
        setTimeout(() => setBusy(false), Math.max(0, 500 - (Date.now() - began)));
      });
    };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: true });
    el.addEventListener('touchend', up, { passive: true });
    el.addEventListener('touchcancel', up, { passive: true });
    return () => {
      el.removeEventListener('touchstart', down); el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', up); el.removeEventListener('touchcancel', up);
    };
  }, [el]);
  const p = busy ? 1 : pullProgress(pull);
  if (!busy && p <= 0) return null;
  return <div className={'ptr' + (busy ? ' on' : '')} style={{ top: top + 10, opacity: busy ? 1 : Math.min(1, p * 1.4) }} role="status" aria-label={busy ? 'Checking for updates' : 'Pull to check for updates'}>
    <i style={busy ? undefined : { background: `conic-gradient(var(--ink) ${Math.round(p * 360)}deg, var(--line-strong) 0)` }} />
  </div>;
}
