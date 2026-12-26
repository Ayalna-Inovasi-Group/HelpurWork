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
        error: 'This email is already registered. Try signing in with that email.',
        fields: { email: 'Email is already registered.' },
      });
    }

    const user = await createUser({ name, email, passwordHash: await hashPassword(password), role: 'user' });
    log('info', `New user registered: ${email}.`);

    return res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    log('error', `POST /api/auth/register gagal: ${err.message}`);
    return res.status(500).json({ error: 'Failed to create the account.', detail: err.message });
  }
});

authRouter.post('/login', async (req, res) => {
  try {
    const body = req.body || {};
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');

    const fields = {};
    if (!email) fields.email = 'Email is required.';
    if (!password) fields.password = 'Password is required.';
    if (fields.email || fields.password) {
      return res.status(400).json({ error: fields.email || fields.password, fields });
    }

    const user = await findUserByEmail(email);
    const valid = user ? await verifyPassword(password, user.password_hash) : false;
    if (!user || !valid) {
      return res.status(401).json({
        error: 'Incorrect email or password.',
        fields: { password: 'Incorrect email or password.' },
      });
    }

    // Akun yang diblokir tetap ditolak meski password benar — sertakan alasannya.
    if (user.status === 'banned') {
      log('warn', `Sign-in rejected for a banned account: ${email}.`);
      return res.status(403).json(banPayload(user));
    }

    return res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    log('error', `POST /api/auth/login gagal: ${err.message}`);
    return res.status(500).json({ error: 'Failed to sign in.', detail: err.message });
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});
