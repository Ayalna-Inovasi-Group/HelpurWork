import { Router } from 'express';
import { requireAuth } from '../lib/auth.js';
import { getWarningForUser, listWarnings, markWarningRead } from '../lib/db.js';

export const meRouter = Router();

/** GET /api/me/warnings — peringatan dari admin untuk user yang sedang login (default belum dibaca). */
meRouter.get('/warnings', requireAuth, async (req, res) => {
  const includeAll = String(req.query.all || '') === '1';
  const warnings = await listWarnings(req.user.id, { unreadOnly: !includeAll });
  return res.json({ warnings, count: warnings.length });
});

/** PATCH /api/me/warnings/:id/read — tandai satu peringatan sudah dibaca. */
meRouter.patch('/warnings/:id/read', requireAuth, async (req, res) => {
  const updated = await markWarningRead(req.params.id, req.user.id);
  if (!updated) {
    return res.status(404).json({ error: 'Peringatan tidak ditemukan untuk akun ini.' });
  }
  return res.json({ warning: await getWarningForUser(req.params.id, req.user.id) });
});
