import { Router } from 'express';
import { createUser, findUserByEmail, publicUser } from '../lib/db.js';
import { banPayload, hashPassword, requireAuth, signToken, verifyPassword } from '../lib/auth.js';
import { normalizeEmail, normalizeName, validateUserInput } from '../lib/userInput.js';
import { log } from '../lib/telemetry.js';

export const authRouter = Router();

authRouter.post('/register', async (req, res) => {
  try {
    const body = req.body || {};
    const name = normalizeName(body.name);
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');

    const { fields, message } = validateUserInput({ name, email, password });
    if (message) {
      return res.status(400).json({ error: message, fields });
    }

    const existingUser = await findUserByEmail(email);
    if (existingUser) {
      return res.status(409).json({
        error: 'Email ini sudah terdaftar. Coba masuk dengan email tersebut.',
        fields: { email: 'Email sudah terdaftar.' },
      });
    }

    const user = await createUser({ name, email, passwordHash: await hashPassword(password), role: 'user' });
    log('info', `Pengguna baru terdaftar: ${email}.`);

    return res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    log('error', `POST /api/auth/register gagal: ${err.message}`);
    return res.status(500).json({ error: 'Gagal membuat akun.', detail: err.message });
  }
});

authRouter.post('/login', async (req, res) => {
  try {
    const body = req.body || {};
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');

    const fields = {};
    if (!email) fields.email = 'Email wajib diisi.';
    if (!password) fields.password = 'Password wajib diisi.';
    if (fields.email || fields.password) {
      return res.status(400).json({ error: fields.email || fields.password, fields });
    }

    const user = await findUserByEmail(email);
    const valid = user ? await verifyPassword(password, user.password_hash) : false;
    if (!user || !valid) {
      return res.status(401).json({
        error: 'Email atau password salah.',
        fields: { password: 'Email atau password salah.' },
      });
    }

    // Akun yang diblokir tetap ditolak meski password benar — sertakan alasannya.
    if (user.status === 'banned') {
      log('warn', `Login ditolak untuk akun yang diblokir: ${email}.`);
      return res.status(403).json(banPayload(user));
    }

    return res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    log('error', `POST /api/auth/login gagal: ${err.message}`);
    return res.status(500).json({ error: 'Gagal masuk.', detail: err.message });
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});
