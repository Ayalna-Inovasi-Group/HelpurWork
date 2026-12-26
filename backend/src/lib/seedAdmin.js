import { config } from '../config.js';
import { createUser, findUserByEmail } from './db.js';
import { hashPassword } from './auth.js';
import { log } from './telemetry.js';

/**
 * Seed 1 akun admin default dari env `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME`.
 * Aman dipanggil setiap startup:
 * - email belum ada  → dibuat dengan role admin
 * - email sudah ada  → tidak diubah (mencegah privilege escalation lewat email yang sama)
 */
export async function seedDefaultAdmin() {
  const email = config.admin.email;
  const password = config.admin.password;

  if (!email || !password) {
    return { seeded: false, reason: 'ADMIN_EMAIL / ADMIN_PASSWORD belum diisi di backend/.env' };
  }

  const existing = await findUserByEmail(email);
  if (existing) {
    if (existing.role !== 'admin') {
      log('warn', `ADMIN_EMAIL (${email}) is already registered as a regular user — the account is not promoted automatically.`);
      return { seeded: false, reason: 'email sudah terdaftar sebagai user biasa' };
    }
    return { seeded: false, reason: 'admin sudah ada', user: existing };
  }

  const admin = await createUser({
    name: config.admin.name,
    email,
    passwordHash: await hashPassword(password),
    role: 'admin',
  });
  log('info', `Akun admin default dibuat: ${email}.`);
  return { seeded: true, user: admin };
}
