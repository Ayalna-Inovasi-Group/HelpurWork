import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { findUserById, publicUser } from './db.js';

/** Utilitas autentikasi: hash password (bcryptjs) + token JWT + middleware Express. */

export async function hashPassword(password) {
  return bcrypt.hash(String(password), config.auth.passwordRounds);
}

export async function verifyPassword(password, passwordHash) {
  if (!passwordHash) return false;
  return bcrypt.compare(String(password), passwordHash);
}

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name },
    config.auth.jwtSecret,
    { expiresIn: config.auth.jwtExpiresIn },
  );
}

function readToken(req) {
  const header = String(req.headers?.authorization || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/** Validasi token -> user publik, atau null bila tidak ada/tidak valid. */
async function authenticate(req) {
  const token = readToken(req);
  if (!token) return null;
  const payload = jwt.verify(token, config.auth.jwtSecret);
  const user = await findUserById(String(payload.sub || ''));
  if (!user) return null;
  return publicUser(user);
}

export async function requireAuth(req, res, next) {
  try {
    const user = await authenticate(req);
    if (!user) {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu untuk membuka halaman ini.' });
    }
    if (user.status === 'banned') {
      return res.status(403).json(banPayload(user));
    }
    req.user = user;
    return next();
  } catch (err) {
    const expired = err?.name === 'TokenExpiredError';
    return res.status(401).json({
      error: expired
        ? 'Sesi login sudah kedaluwarsa. Silakan masuk kembali.'
        : 'Token login tidak valid. Silakan masuk kembali.',
    });
  }
}

/** Payload 403 yang seragam saat akun sedang diblokir (login maupun token lama). */
export function banPayload(user) {
  const reason = user?.ban_reason || null;
  return {
    error: reason
      ? `Akun ini diblokir oleh admin. Alasan: ${reason}`
      : 'Akun ini diblokir oleh admin. Hubungi admin untuk membuka blokir.',
    code: 'ACCOUNT_BANNED',
    ban_reason: reason,
    banned_at: user?.banned_at || null,
  };
}

/** Wajib dipasang setelah requireAuth — hanya role admin yang boleh lewat. */
export function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Silakan masuk terlebih dahulu untuk membuka halaman ini.' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Akses ditolak. Halaman ini khusus admin.' });
  }
  return next();
}

/** Untuk endpoint yang boleh diakses tamu tetapi bisa dipersonalisasi. */
export async function optionalAuth(req, res, next) {
  try {
    req.user = await authenticate(req);
  } catch {
    req.user = null;
  }
  return next();
}
