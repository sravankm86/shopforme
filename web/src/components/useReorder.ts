'use client';
import { useEffect, type RefObject } from 'react';

// Dec 29 (his ask, "All three"): press and hold a tile in Shop, Wardrobe or Outfits, drag it and let go to move it. A tile
// moves only inside its own group (its section, or its grid when there are no sections). A tap still opens the tile and a
// quick swipe still scrolls: the hold must last HOLD ms with the finger still before the tile lifts.
const HOLD = 380;
const SLOP = 8;

type Drag = { key: string; tile: HTMLElement; group: Element | null; x: number; y: number; on: boolean; timer: ReturnType<typeof setTimeout>; clone?: HTMLElement; over?: string | null };

export function useReorder(root: RefObject<HTMLElement | null>, onDrop: RefObject<((key: string, over: string) => void) | null>, ready: boolean) {
  useEffect(() => {
    const el = root.current;
    if (!el || !ready) return;
    let d: Drag | null = null;
    let swallowTap = false;
    const groupOf = (x: Element) => x.closest('section.sec') ?? x.closest('.g2,.g3,.g4');
    const tileAt = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('[data-ord]') : null);
    const end = () => {
      if (!d) return;
      clearTimeout(d.timer);
      d.clone?.remove();
      el.querySelectorAll('.lift,.drop').forEach((x) => x.classList.remove('lift', 'drop'));
      el.style.touchAction = '';
      d = null;
    };
    const down = (e: PointerEvent) => {
      if (e.button > 0) return;
      const tile = tileAt(e.target);
      if (!tile || !el.contains(tile)) return;
      const drag: Drag = { key: tile.dataset.ord!, tile, group: groupOf(tile), x: e.clientX, y: e.clientY, on: false, timer: setTimeout(() => {
        if (d !== drag) return;
        drag.on = true;
        tile.classList.add('lift');
        const r = tile.getBoundingClientRect();
        // A copy of the tile follows the finger, inside the app so it keeps the tile's look.
        const c = document.createElement('div');
        c.className = 'dragc ' + tile.className.replace(/\b(lift|drop)\b/g, '');
        c.setAttribute('aria-hidden', 'true');
        c.innerHTML = tile.innerHTML;
        c.style.width = r.width + 'px';
        c.style.height = r.height + 'px';
        c.style.left = drag.x + 'px';
        c.style.top = drag.y + 'px';
        (el.closest('.stylist') ?? document.body).appendChild(c);
        drag.clone = c;
        el.style.touchAction = 'none';
        navigator.vibrate?.(10);
      }, HOLD) };
      d = drag;
    };
    const move = (e: PointerEvent) => {
      if (!d) return;
      if (!d.on) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > SLOP) end(); return; }
      e.preventDefault();
      if (d.clone) { d.clone.style.left = e.clientX + 'px'; d.clone.style.top = e.clientY + 'px'; }
      let over = tileAt(document.elementFromPoint(e.clientX, e.clientY));
      if (over && (groupOf(over) !== d.group || !el.contains(over))) over = null;
      el.querySelectorAll('.drop').forEach((x) => { if (x !== over) x.classList.remove('drop'); });
      if (over && over !== d.tile) over.classList.add('drop');
      d.over = over && over !== d.tile ? over.dataset.ord ?? null : null;
      const r = el.getBoundingClientRect();
      if (e.clientY < r.top + 60) el.scrollTop -= 12;
      else if (e.clientY > r.bottom - 60) el.scrollTop += 12;
    };
    const up = () => {
      if (!d) return;
      const { on, key, over } = d;
      end();
      if (!on) return;
      swallowTap = true;
      setTimeout(() => { swallowTap = false; }, 60);
      if (over && over !== key) onDrop.current?.(key, over);
    };
    const cancel = () => { if (d && !d.on) end(); };
    const touchMove = (e: TouchEvent) => { if (d?.on) e.preventDefault(); };
    const dragStart = (e: DragEvent) => { if (tileAt(e.target)) e.preventDefault(); };
    const click = (e: MouseEvent) => { if (swallowTap && tileAt(e.target)) { e.stopPropagation(); e.preventDefault(); } };
    const menu = (e: Event) => { if (d?.on || tileAt(e.target) && d) e.preventDefault(); };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    el.addEventListener('touchmove', touchMove, { passive: false });
    el.addEventListener('dragstart', dragStart);
    el.addEventListener('click', click, true);
    el.addEventListener('contextmenu', menu);
    return () => {
      end();
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      el.removeEventListener('touchmove', touchMove);
      el.removeEventListener('dragstart', dragStart);
      el.removeEventListener('click', click, true);
      el.removeEventListener('contextmenu', menu);
    };
  }, [root, onDrop, ready]);
}
