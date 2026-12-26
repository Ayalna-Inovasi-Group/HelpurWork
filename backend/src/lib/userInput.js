/**
 * Validasi input user yang dipakai bersama oleh /api/auth/* dan /api/admin/users.
 * Mengembalikan pesan per-field agar frontend bisa menampilkannya inline.
 */

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const NAME_MAX = 80;
export const PASSWORD_MIN = 6;
export const PASSWORD_MAX = 128;

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

export function normalizeName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

/**
 * @param {{ name: string, email: string, password?: string, passwordRequired?: boolean, skip?: string[] }} input
 */
export function validateUserInput({ name, email, password = '', passwordRequired = true, skip = [] }) {
  const fields = {};

  if (!skip.includes('name')) {
    if (name.length < 2) fields.name = 'Nama minimal 2 karakter.';
    else if (name.length > NAME_MAX) fields.name = `Nama maksimal ${NAME_MAX} karakter.`;
  }

  if (!skip.includes('email')) {
    if (!email) fields.email = 'Email wajib diisi.';
    else if (!EMAIL_RE.test(email) || email.length > 160) fields.email = 'Format email belum benar.';
  }

  if (!skip.includes('password') && (passwordRequired || password)) {
    if (password.length < PASSWORD_MIN) fields.password = `Password minimal ${PASSWORD_MIN} karakter.`;
    else if (password.length > PASSWORD_MAX) fields.password = `Password maksimal ${PASSWORD_MAX} karakter.`;
  }

  const message = fields.name || fields.email || fields.password || null;
  return { fields, message };
}
