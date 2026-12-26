import { Router } from 'express';
import { hashPassword, requireAdmin, requireAuth } from '../lib/auth.js';
import {
  aiUsageSummary,
  clearUserBan,
  countAdminsExcept,
  createUser,
  createWarning,
  deleteUser,
  findUserByEmail,
  findUserById,
  getUserAdminRow,
  guardrailViolationCounts,
  listGuardrailLogs,
  listUsers,
  listWarnings,
  setUserBan,
  updateUserRow,
} from '../lib/db.js';
import { VIOLATION_LABELS, normalizeViolationType } from '../lib/guardrails.js';
import { normalizeEmail, normalizeName, validateUserInput } from '../lib/userInput.js';
import { clampText } from '../lib/text.js';
import { getAiFailureStats, log } from '../lib/telemetry.js';

export const adminRouter = Router();

/** Semua endpoint di bawah ini khusus admin. */
adminRouter.use(requireAuth, requireAdmin);

/* ------------------------------------------------------------------ *
 * CRUD User
 * ------------------------------------------------------------------ */

adminRouter.get('/users', async (req, res) => {
  const search = clampText(String(req.query.search || '').trim(), 80);
  const role = ['admin', 'user'].includes(String(req.query.role || '')) ? String(req.query.role) : '';
  const status = ['active', 'banned'].includes(String(req.query.status || '')) ? String(req.query.status) : '';
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 8));

  const { users, total } = await listUsers({
    search,
    role,
    status,
    limit,
    offset: (page - 1) * limit,
  });

  return res.json({
    users,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    filters: { search, role, status },
  });
});

adminRouter.post('/users', async (req, res) => {
  try {
    const body = req.body || {};
    const name = normalizeName(body.name);
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    const role = body.role === 'admin' ? 'admin' : 'user';

    const { fields, message } = validateUserInput({ name, email, password });
    if (message) {
      return res.status(400).json({ error: message, fields });
    }

    if (await findUserByEmail(email)) {
      return res.status(409).json({
        error: 'Email ini sudah dipakai akun lain.',
        fields: { email: 'Email sudah terdaftar.' },
      });
    }

    const created = await createUser({ name, email, passwordHash: await hashPassword(password), role });
    log('info', `Admin ${req.user.email} membuat user baru: ${email} (${role}).`);
    return res.status(201).json({ user: await getUserAdminRow(created.id) });
  } catch (err) {
    log('error', `POST /api/admin/users gagal: ${err.message}`);
    return res.status(500).json({ error: 'Gagal membuat user.', detail: err.message });
  }
});

adminRouter.patch('/users/:id', async (req, res) => {
  try {
    const target = await findUserById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User tidak ditemukan.' });

    const body = req.body || {};
    const patch = {};

    if (body.name !== undefined) {
      const name = normalizeName(body.name);
      const check = validateUserInput({ name, email: target.email, skip: ['email', 'password'] });
      if (check.fields.name) return res.status(400).json({ error: check.fields.name, fields: check.fields });
      patch.name = name;
    }

    if (body.email !== undefined) {
      const email = normalizeEmail(body.email);
      const check = validateUserInput({ name: target.name, email, skip: ['name', 'password'] });
      if (check.fields.email) return res.status(400).json({ error: check.fields.email, fields: check.fields });
      const existing = await findUserByEmail(email);
      if (existing && existing.id !== target.id) {
        return res.status(409).json({
          error: 'Email ini sudah dipakai akun lain.',
          fields: { email: 'Email sudah terdaftar.' },
        });
      }
      patch.email = email;
    }

    if (body.role !== undefined) {
      const role = body.role === 'admin' ? 'admin' : 'user';
      if (target.id === req.user.id && role !== 'admin') {
        return res.status(400).json({ error: 'Anda tidak bisa menurunkan role akun sendiri.' });
      }
      if (target.role === 'admin' && role === 'user' && (await countAdminsExcept(target.id)) === 0) {
        return res.status(400).json({ error: 'Admin terakhir tidak bisa diturunkan menjadi user.' });
      }
      patch.role = role;
    }

    if (body.password !== undefined && String(body.password) !== '') {
      const password = String(body.password);
      const check = validateUserInput({ name: target.name, email: target.email, password, skip: ['name', 'email'] });
      if (check.fields.password) {
        return res.status(400).json({ error: check.fields.password, fields: check.fields });
      }
      patch.passwordHash = await hashPassword(password);
    }

    if (!Object.keys(patch).length) {
      return res.status(400).json({ error: 'Tidak ada perubahan yang dikirim.' });
    }

    await updateUserRow(target.id, patch);
    log('info', `Admin ${req.user.email} memperbarui user ${target.email}.`);
    return res.json({ user: await getUserAdminRow(target.id) });
  } catch (err) {
    log('error', `PATCH /api/admin/users/${req.params.id} gagal: ${err.message}`);
    return res.status(500).json({ error: 'Gagal memperbarui user.', detail: err.message });
  }
});

adminRouter.delete('/users/:id', async (req, res) => {
  const target = await findUserById(req.params.id);
  if (!target) return res.status(404).json({ error: 'User tidak ditemukan.' });
  if (target.id === req.user.id) {
    return res.status(400).json({ error: 'Anda tidak bisa menghapus akun sendiri.' });
  }
  if (target.role === 'admin' && (await countAdminsExcept(target.id)) === 0) {
    return res.status(400).json({ error: 'Admin terakhir tidak bisa dihapus.' });
  }

  await deleteUser(target.id);
  log('info', `Admin ${req.user.email} menghapus user ${target.email}.`);
  return res.json({ ok: true, id: target.id });
});

/* ------------------------------------------------------------------ *
 * Ban / unban
 * ------------------------------------------------------------------ */

adminRouter.post('/users/:id/ban', async (req, res) => {
  const target = await findUserById(req.params.id);
  if (!target) return res.status(404).json({ error: 'User tidak ditemukan.' });
  if (target.id === req.user.id) {
    return res.status(400).json({ error: 'Anda tidak bisa mem-ban akun sendiri.' });
  }
  if (target.role === 'admin' && (await countAdminsExcept(target.id)) === 0) {
    return res.status(400).json({ error: 'Admin terakhir tidak bisa di-ban.' });
  }

  const reason = clampText(String(req.body?.reason || '').trim(), 500);
  if (!reason) {
    return res.status(400).json({
      error: 'Alasan ban wajib diisi.',
      fields: { reason: 'Alasan ban wajib diisi.' },
    });
  }

  await setUserBan(target.id, reason);
  log('warn', `Admin ${req.user.email} mem-ban ${target.email}: ${reason}`);
  return res.json({ user: await getUserAdminRow(target.id) });
});

adminRouter.post('/users/:id/unban', async (req, res) => {
  const target = await findUserById(req.params.id);
  if (!target) return res.status(404).json({ error: 'User tidak ditemukan.' });

  await clearUserBan(target.id);
  log('info', `Admin ${req.user.email} membuka blokir ${target.email}.`);
  return res.json({ user: await getUserAdminRow(target.id) });
});

/* ------------------------------------------------------------------ *
 * Warning
 * ------------------------------------------------------------------ */

adminRouter.post('/users/:id/warn', async (req, res) => {
  const target = await findUserById(req.params.id);
  if (!target) return res.status(404).json({ error: 'User tidak ditemukan.' });

  const message = clampText(String(req.body?.message || '').trim(), 1000);
  if (!message) {
    return res.status(400).json({
      error: 'Pesan peringatan wajib diisi.',
      fields: { message: 'Pesan peringatan wajib diisi.' },
    });
  }

  await createWarning({ userId: target.id, adminId: req.user.id, message });
  log('info', `Admin ${req.user.email} mengirim peringatan ke ${target.email}.`);
  return res.status(201).json({
    warnings: await listWarnings(target.id),
    user: await getUserAdminRow(target.id),
  });
});

adminRouter.get('/users/:id/warnings', async (req, res) => {
  const target = await findUserById(req.params.id);
  if (!target) return res.status(404).json({ error: 'User tidak ditemukan.' });
  return res.json({
    user: { id: target.id, name: target.name, email: target.email },
    warnings: await listWarnings(target.id),
  });
});

/* ------------------------------------------------------------------ *
 * Statistik penggunaan AI
 * ------------------------------------------------------------------ */

adminRouter.get('/ai-usage', async (req, res) => {
  const days = Number(req.query.days) === 30 ? 30 : 7;
  const summary = await aiUsageSummary({ days });
  // Runtime (sejak server hidup): jumlah panggilan AI sukses vs gagal/retry agar
  // admin langsung tahu bila provider bermasalah tanpa menunggu laporan user.
  const runtime = getAiFailureStats();
  return res.json({
    ...summary,
    runtime: {
      success: runtime.success,
      failures: runtime.failures,
      retries: runtime.retries,
      breakdown: runtime.breakdown,
      recent: runtime.recent,
    },
  });
});

/* ------------------------------------------------------------------ *
 * Log Guardrail / Pelanggaran (AI Document Agent)
 * ------------------------------------------------------------------ */

adminRouter.get('/guardrail-logs', async (req, res) => {
  try {
    const search = clampText(String(req.query.search || '').trim(), 80);
    const violationType = normalizeViolationType(req.query.violation_type || req.query.violationType || '') || '';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));

    const [{ logs, total }, counts] = await Promise.all([
      listGuardrailLogs({ search, violationType, limit, offset: (page - 1) * limit }),
      guardrailViolationCounts(),
    ]);

    return res.json({
      logs: logs.map((item) => ({
        ...item,
        violation_label: VIOLATION_LABELS[item.violation_type] || item.violation_type,
      })),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      counts,
      filters: { search, violation_type: violationType },
    });
  } catch (err) {
    log('error', `GET /api/admin/guardrail-logs gagal: ${err.message}`);
    return res.status(500).json({ error: 'Gagal memuat log guardrail.', detail: err.message });
  }
});
