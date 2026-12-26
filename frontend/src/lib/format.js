export const PLACEHOLDER_PATTERN = /\[ISI_MANUAL:[^\]]*\]/g;

export function formatNumber(value, digits = 0) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: digits }).format(Number(value));
}

export function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Number(bytes) || 0;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function formatUptime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days) return `${days} hari ${hours} jam`;
  if (hours) return `${hours} jam ${minutes} mnt`;
  if (minutes) return `${minutes} mnt ${secs} dtk`;
  return `${secs} dtk`;
}

export function timeAgo(isoOrMs) {
  if (!isoOrMs) return '—';
  const then = typeof isoOrMs === 'number' ? isoOrMs : new Date(isoOrMs).getTime();
  const diff = Math.max(0, Date.now() - then);
  const secs = Math.round(diff / 1000);
  if (secs < 5) return 'baru saja';
  if (secs < 60) return `${secs} dtk lalu`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} mnt lalu`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  return `${Math.round(hours / 24)} hari lalu`;
}

export function clockTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '—';
  }
}

/** Hitung semua placeholder merah di dalam dokumen. */
export function collectPlaceholders(value, out = []) {
  if (typeof value === 'string') {
    const found = value.match(PLACEHOLDER_PATTERN);
    if (found) out.push(...found);
  } else if (Array.isArray(value)) {
    value.forEach((item) => collectPlaceholders(item, out));
  } else if (value && typeof value === 'object') {
    const hasTypedPayload = (value.doc_type === 'docx' && value.docx?.html)
      || (value.doc_type === 'pptx' && value.pptx?.slides?.length)
      || (value.doc_type === 'xlsx' && value.xlsx?.sheets?.length);
    for (const [key, item] of Object.entries(value)) {
      // `sections`/`subtitle` hanya metadata untuk dokumen legacy.
      if (hasTypedPayload && (key === 'sections' || key === 'subtitle')) continue;
      collectPlaceholders(item, out);
    }
  }
  return out;
}

export function persistLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage penuh / diblokir */
  }
}

export function readLocal(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function startOfLocalDay(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * Kelompokkan riwayat dokumen untuk sidebar: Hari Ini, Kemarin, Lebih Lama.
 * Urutan item di dalam grup mengikuti urutan dari server (terbaru di atas).
 */
export function groupSessionsByDay(sessions = []) {
  const today = startOfLocalDay(new Date());
  const yesterday = today - 86400000;
  const groups = [
    { key: 'today', label: 'Hari Ini', items: [] },
    { key: 'yesterday', label: 'Kemarin', items: [] },
    { key: 'older', label: 'Lebih Lama', items: [] },
  ];

  for (const item of sessions) {
    const day = startOfLocalDay(item.updated_at || item.created_at || Date.now());
    const target = day == null || day >= today
      ? groups[0]
      : day >= yesterday
        ? groups[1]
        : groups[2];
    target.items.push(item);
  }

  return groups.filter((group) => group.items.length > 0);
}

/** Inisial nama untuk avatar kecil di navbar / rail sidebar. */
export function initialsOf(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

