const BASE = import.meta.env.VITE_API_BASE || '/api';
const TOKEN_KEY = 'helpurwork-token';

/** Bahasa aktif UI (`id` default | `en`) — dibaca dari localStorage. */
export function activeLang() {
  try {
    return localStorage.getItem('helpurwork_lang') === 'en' ? 'en' : 'id';
  } catch {
    return 'id';
  }
}

/** Error API dengan status HTTP + pesan per-field (bila dikirim backend). */
export class ApiError extends Error {
  constructor(message, status = 0, fields = null, meta = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fields = fields;
    this.code = meta.code || null;
    this.banReason = meta.banReason || null;
  }
}

const BAN_KEY = 'helpurwork-ban';

function rememberBan(reason) {
  try {
    sessionStorage.setItem(BAN_KEY, JSON.stringify({ reason: reason || '' }));
  } catch {
    /* sessionStorage diblokir */
  }
}

/** Ambil (dan hapus) alasan ban yang tersimpan sesaat — dipakai halaman /login. */
export function consumeBanNotice() {
  try {
    const raw = sessionStorage.getItem(BAN_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(BAN_KEY);
    const parsed = JSON.parse(raw);
    return typeof parsed?.reason === 'string' ? parsed.reason : '';
  } catch {
    return null;
  }
}

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* localStorage diblokir */
  }
}

export function clearToken() {
  setToken(null);
}

function notifyUnauthorized() {
  try {
    window.dispatchEvent(new CustomEvent('helpurwork:unauthorized'));
  } catch {
    /* abaikan */
  }
}

async function readError(response) {
  try {
    const data = await response.json();
    return {
      message: data?.error || data?.detail || `Request failed (${response.status})`,
      fields: data?.fields || null,
      code: data?.code || null,
      banReason: data?.ban_reason || null,
    };
  } catch {
    return { message: `Request failed (${response.status})`, fields: null, code: null, banReason: null };
  }
}

async function request(path, options = {}) {
  const { method = 'GET', body, auth = true, headers } = options;
  const token = auth ? getToken() : null;

  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-HelpUrWork-Lang': activeLang(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    const { message, fields, code, banReason } = await readError(response);
    const banned = code === 'ACCOUNT_BANNED';
    if (banned) rememberBan(banReason);
    if (auth && (response.status === 401 || banned)) {
      clearToken();
      notifyUnauthorized();
    }
    throw new ApiError(message, response.status, fields, { code, banReason });
  }

  if (response.status === 204) return null;
  return response.json();
}

function queryString(params = {}) {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '');
  if (!entries.length) return '';
  return `?${new URLSearchParams(entries.map(([key, value]) => [key, String(value)])).toString()}`;
}

async function exportDocument(format, payload) {
  const token = getToken();
  const response = await fetch(`${BASE}/export/${format}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-HelpUrWork-Lang': activeLang(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const { message, fields, code, banReason } = await readError(response);
    throw new ApiError(message, response.status, fields, { code, banReason });
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/) || disposition.match(/filename\*=UTF-8''([^;]+)/);
  const filename = match ? decodeURIComponent(match[1]) : `document.${format}`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return { filename, bytes: blob.size };
}

export const api = {
  /* Autentikasi */
  register: (payload) => request('/auth/register', { method: 'POST', body: payload, auth: false }),
  login: (payload) => request('/auth/login', { method: 'POST', body: payload, auth: false }),
  me: () => request('/auth/me'),

  /* Chat AI Document Agent — `lang` aktif selalu ikut dikirim ke backend */
  chat: (payload) => request('/chat', { method: 'POST', body: { ...payload, lang: payload?.lang || activeLang() } }),
  chatPlan: (payload) => request('/chat/plan', { method: 'POST', body: { ...payload, lang: payload?.lang || activeLang() } }),
  chatGenerate: (payload) => request('/chat/generate', { method: 'POST', body: { ...payload, lang: payload?.lang || activeLang() } }),

  /* Riwayat dokumen / sesi */
  sessions: {
    list: () => request('/sessions'),
    create: (payload = {}) => request('/sessions', { method: 'POST', body: payload }),
    get: (id) => request(`/sessions/${encodeURIComponent(id)}`),
    rename: (id, title) => request(`/sessions/${encodeURIComponent(id)}`, { method: 'PATCH', body: { title } }),
    saveDocument: (id, payload) => request(`/sessions/${encodeURIComponent(id)}/document`, { method: 'PATCH', body: payload }),
    remove: (id) => request(`/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  },

  /* Notifikasi & peringatan untuk user yang login */
  warnings: {
    list: () => request('/me/warnings'),
    read: (id) => request(`/me/warnings/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
  },

  /* Area admin (butuh role admin) */
  admin: {
    users: {
      list: (params = {}) => request(`/admin/users${queryString(params)}`),
      create: (payload) => request('/admin/users', { method: 'POST', body: payload }),
      update: (id, payload) => request(`/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
      remove: (id) => request(`/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
      ban: (id, reason) => request(`/admin/users/${encodeURIComponent(id)}/ban`, { method: 'POST', body: { reason } }),
      unban: (id) => request(`/admin/users/${encodeURIComponent(id)}/unban`, { method: 'POST' }),
      warn: (id, message) => request(`/admin/users/${encodeURIComponent(id)}/warn`, { method: 'POST', body: { message } }),
      warnings: (id) => request(`/admin/users/${encodeURIComponent(id)}/warnings`),
    },
    aiUsage: (days = 7) => request(`/admin/ai-usage?days=${Number(days) === 30 ? 30 : 7}`),
    guardrailLogs: (params = {}) => request(`/admin/guardrail-logs${queryString(params)}`),
  },

  stats: () => request('/stats'),
  aiPing: () => request('/ai/ping', { auth: false }),
  exportDocument,
};
