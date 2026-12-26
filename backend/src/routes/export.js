import { Router } from 'express';
import { getSessionForUser } from '../lib/db.js';
import { requireAuth } from '../lib/auth.js';
import { buildDocx } from '../lib/exporters/docx.js';
import { buildPptx } from '../lib/exporters/pptx.js';
import { buildXlsx } from '../lib/exporters/xlsx.js';
import { slugify } from '../lib/text.js';
import { log, recordExport } from '../lib/telemetry.js';

export const exportRouter = Router();

const MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

function isUsableDocument(doc) {
  if (!doc || typeof doc !== 'object') return false;
  if (doc.doc_type === 'docx' && doc.docx?.html) return true;
  if (doc.doc_type === 'pptx' && doc.pptx?.slides?.length) return true;
  if (doc.doc_type === 'xlsx' && doc.xlsx?.sheets?.length) return true;
  return Array.isArray(doc.sections) && doc.sections.length > 0;
}

async function resolveDocument(req, body) {
  if (isUsableDocument(body?.document)) {
    return body.document;
  }
  // Fallback: ambil dokumen dari database, hanya bila sesi milik user yang login.
  const sessionId = String(body?.sessionId || body?.session_id || '').trim();
  if (sessionId && req.user) {
    const row = await getSessionForUser(sessionId, req.user.id);
    if (isUsableDocument(row?.document_json)) return row.document_json;
  }
  return null;
}

async function handleExport(req, res, format) {
  const started = Date.now();
  try {
    const body = req.body || {};
    const document = await resolveDocument(req, body);
    if (!document) {
      return res.status(400).json({ error: 'Document not found. Send a { document } or a { sessionId } that belongs to your account.' });
    }

    const base = slugify(body.filename || document.title || 'document', 'document');
    const filename = `${base}.${format}`;
    let buffer;
    if (format === 'docx') buffer = await buildDocx(document);
    else if (format === 'pptx') buffer = await buildPptx(document);
    else buffer = await buildXlsx(document);

    recordExport({ format, ok: true, bytes: buffer.length });
    log('info', `${format.toUpperCase()} export succeeded (${(buffer.length / 1024).toFixed(1)} KB) in ${Date.now() - started} ms.`);

    res.setHeader('Content-Type', MIME[format]);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('X-HelpurWork-Bytes', String(buffer.length));
    return res.end(buffer);
  } catch (err) {
    recordExport({ format, ok: false });
    log('error', `${format.toUpperCase()} export failed: ${err.message}`);
    return res.status(500).json({ error: `Failed to build the ${format.toUpperCase()} file.`, detail: err.message });
  }
}

exportRouter.post('/docx', requireAuth, (req, res) => handleExport(req, res, 'docx'));
exportRouter.post('/pptx', requireAuth, (req, res) => handleExport(req, res, 'pptx'));
exportRouter.post('/xlsx', requireAuth, (req, res) => handleExport(req, res, 'xlsx'));
