import { useEffect, useRef, useState } from 'react';
import { FONT_GROUPS, fontPreviewStack } from './editorUtils.js';

export function Toolbar({ children, className = '' }) {
  return (
    <div
      className={`flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface px-2 py-1.5 shadow-card ${className}`}
      role="toolbar"
    >
      {children}
    </div>
  );
}

export function Divider() {
  return <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />;
}

export function ToolButton({ children, onClick, title, active = false, disabled = false, keepSelection = true }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onMouseDown={keepSelection ? (event) => event.preventDefault() : undefined}
      onClick={onClick}
      className={[
        'inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 text-[0.74rem] font-medium transition',
        active ? 'bg-primary text-primaryfg' : 'text-muted hover:bg-surface2 hover:text-fg',
        disabled ? 'cursor-not-allowed opacity-40' : '',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

export function ToolSelect({ label, value, onChange, options, title }) {
  const normalized = options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option));
  return (
    <label className="inline-flex items-center" title={title || label}>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-7 max-w-[8.5rem] rounded-lg border border-line bg-surface px-1.5 text-[0.7rem] text-fg outline-none transition focus:border-accent"
      >
        {normalized.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

/**
 * Dropdown font khusus (menggantikan `<select>` untuk daftar font yang panjang).
 * - Tiap opsi ditulis dengan font-family-nya sendiri → user langsung melihat preview gayanya.
 * - `max-h-64 overflow-y-auto` agar daftar ±26 font standar Office tetap ringkas & bisa di-scroll.
 * - `onMouseDown` di-preventDefault supaya seleksi teks di editor (contentEditable) tidak hilang.
 */
export function ToolFontSelect({ label = 'Font', title, value = 'Lexend', onChange, groups = FONT_GROUPS }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) setOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  // Saat daftar dibuka, gulir ke font yang sedang aktif.
  useEffect(() => {
    if (!open) return;
    const container = listRef.current;
    const active = container?.querySelector('[data-active="true"]');
    if (!container || !active) return;
    const top = active.offsetTop - container.clientHeight / 2 + active.offsetHeight / 2;
    container.scrollTop = Math.max(0, top);
  }, [open, value]);

  const pick = (next) => {
    setOpen(false);
    if (next !== value) onChange?.(next);
  };

  return (
    <div ref={wrapRef} className="relative inline-flex" title={title || label}>
      <span className="sr-only">{label}</span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${value || 'choose font'}`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-7 max-w-[10rem] items-center gap-1 rounded-lg border border-line bg-surface px-1.5 text-[0.7rem] text-fg outline-none transition hover:border-accent focus:border-accent"
      >
        <span className="truncate" style={{ fontFamily: fontPreviewStack(value) }}>
          {value || 'Font'}
        </span>
        <svg
          viewBox="0 0 16 16"
          className={`h-3 w-3 shrink-0 text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 6.2 8 10l4-3.8" />
        </svg>
      </button>

      {open && (
        <div
          ref={listRef}
          role="listbox"
          aria-label={label}
          className="absolute left-0 top-8 z-[60] max-h-64 w-60 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-page"
        >
          {groups.map((group) => (
            <div key={group.label} role="group" aria-label={group.label} className="pb-1">
              <p className="sticky top-0 z-10 bg-surface px-2 pb-1 pt-1.5 text-[0.54rem] font-semibold uppercase tracking-[0.14em] text-muted">
                {group.label}
              </p>
              {group.fonts.map((font) => {
                const active = font === value;
                return (
                  <button
                    key={font}
                    type="button"
                    role="option"
                    aria-selected={active}
                    data-active={active ? 'true' : 'false'}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(font)}
                    style={{ fontFamily: fontPreviewStack(font) }}
                    className={[
                      'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[0.82rem] transition',
                      active ? 'bg-primary text-primaryfg' : 'text-fg hover:bg-surface2',
                    ].join(' ')}
                  >
                    <span className="truncate">{font}</span>
                    {active && <span aria-hidden="true" className="text-[0.66rem]">✓</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ToolColor({ label, value = '#063737', onChange, icon = 'A' }) {
  const safe = /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#063737';
  return (
    <label
      className="relative inline-flex h-7 w-8 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface text-[0.74rem] font-semibold text-fg transition hover:border-accent"
      title={label}
    >
      <span aria-hidden="true">{icon}</span>
      <span
        className="pointer-events-none absolute bottom-0.5 left-1.5 right-1.5 h-1 rounded-full"
        style={{ background: value === 'transparent' ? '#ffffff' : value }}
        aria-hidden="true"
      />
      <input
        type="color"
        value={safe}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </label>
  );
}
