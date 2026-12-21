'use client';

import { useState, type ReactNode } from 'react';
import { MoreIcon } from './Icons';
import { SheetShell } from './Sheets';

/** Left: requests to change the entity. Right: judgments and information supplied by the user. */
export function CardActionBar({ change, children }: { change?: ReactNode; children: ReactNode }) {
  return <div className="card-action-bar">
    {change && <div className="card-primary-slot" role="group" aria-label="Change actions">{change}</div>}
    <div className="card-action-icons" role="group" aria-label="Feedback actions">{children}</div>
  </div>;
}

export function CardPrimaryAction({ label, icon, onClick, disabled = false }: {
  label: string; icon?: ReactNode; onClick: () => void; disabled?: boolean;
}) {
  return <button type="button" className="card-primary-action" disabled={disabled} onClick={onClick}>{icon}{label}</button>;
}

export function CardIconAction({ label, children, onClick, disabled = false, pressed, expanded, title }: {
  label: string; children: ReactNode; onClick: () => void; disabled?: boolean; pressed?: boolean;
  expanded?: boolean; title?: string;
}) {
  return <button type="button" className="card-icon-action" aria-label={label} title={title ?? label}
    aria-pressed={pressed} aria-expanded={expanded} disabled={disabled} onClick={onClick}>{children}</button>;
}

export interface CardMenuAction {
  label: string;
  icon?: ReactNode;
  onSelect?: () => void;
  href?: string;
  disabled?: boolean;
  detail?: string;
}

/** A single, labeled action sheet works for narrow cards and desktop grids without clipping. */
export function CardMore({ title, actions, disabled = false }: { title: string; actions: CardMenuAction[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!actions.length) return null;
  return <>
    <CardIconAction label={`More actions for ${title}`} title="More actions" expanded={open} disabled={disabled} onClick={() => setOpen(true)}>
      <MoreIcon size={20} />
    </CardIconAction>
    {open && <SheetShell title={title} onClose={() => setOpen(false)}>
      <div className="card-menu-list">
        {actions.map(action => {
          const content = <>{action.icon}<span className="min-w-0 flex-1"><span className="block">{action.label}</span>{action.detail && <span className="block text-xs font-normal text-[var(--muted)]">{action.detail}</span>}</span></>;
          return action.href && !action.disabled
            ? <a key={action.label} className="card-menu-action" href={action.href} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>{content}</a>
            : <button key={action.label} type="button" className="card-menu-action" disabled={action.disabled} onClick={() => { setOpen(false); action.onSelect?.(); }}>{content}</button>;
        })}
      </div>
    </SheetShell>}
  </>;
}
