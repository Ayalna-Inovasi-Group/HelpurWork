/**
 * Jembatan prompt antara Landing Page (publik) dan Workspace (butuh login).
 *
 * Teks prompt disimpan sementara di sessionStorage dengan key `helpurwork_pending_prompt`
 * sehingga tidak hilang ketika user diminta login/daftar lewat modal. Setelah login sukses,
 * Workspace mengambil (dan langsung menghapus) nilai ini untuk auto-resume satu kali kirim.
 */
export const PENDING_PROMPT_KEY = 'helpurwork_pending_prompt';

export function setPendingPrompt(text) {
  const value = String(text || '').trim();
  if (!value) return;
  try {
    sessionStorage.setItem(PENDING_PROMPT_KEY, value);
  } catch {
    /* sessionStorage diblokir / penuh */
  }
}

export function peekPendingPrompt() {
  try {
    const raw = sessionStorage.getItem(PENDING_PROMPT_KEY);
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

/** Ambil sekaligus hapus → mencegah prompt yang sama terkirim dua kali. */
export function consumePendingPrompt() {
  const value = peekPendingPrompt();
  try {
    sessionStorage.removeItem(PENDING_PROMPT_KEY);
  } catch {
    /* abaikan */
  }
  return value;
}

export function clearPendingPrompt() {
  try {
    sessionStorage.removeItem(PENDING_PROMPT_KEY);
  } catch {
    /* abaikan */
  }
}

/** Judul sesi sementara dari potongan awal prompt (maks. 80 karakter). */
export function sessionTitleFromPrompt(text, max = 80) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (!value) return 'New Document';
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1).trimEnd()}…`;
}
