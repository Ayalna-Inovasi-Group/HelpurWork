import { useCallback, useEffect, useState } from 'react';
import Modal from '../Modal.jsx';
import { api } from '../../lib/api.js';
import { formatNumber, timeAgo } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';

const PAGE_SIZE = 8;

const STATUS_FILTERS = [
  { value: '', label: 'Semua status' },
  { value: 'active', label: 'Active' },
  { value: 'banned', label: 'Banned' },
];
const ROLE_FILTERS = [
  { value: '', label: 'Semua role' },
  { value: 'user', label: 'User' },
  { value: 'admin', label: 'Admin' },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const inputClass = (invalid) => [
  'w-full rounded-xl border bg-bg px-3 py-2 text-[0.84rem] text-fg outline-none transition',
  'placeholder:text-muted/60 focus:border-accent',
  invalid ? 'border-danger' : 'border-line',
].join(' ');

const BTN = {
  ghost: 'rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-medium text-muted transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40',
  primary: 'rounded-pill bg-primary px-3.5 py-1.5 text-[0.76rem] font-semibold text-primaryfg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50',
  accent: 'rounded-pill bg-accent px-3.5 py-1.5 text-[0.76rem] font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50',
  danger: 'rounded-pill bg-danger px-3.5 py-1.5 text-[0.76rem] font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50',
};

function Badge({ tone = 'neutral', children }) {
  const styles = {
    ok: { color: 'var(--ok)', borderColor: 'var(--ok)' },
    danger: { color: 'var(--danger)', borderColor: 'var(--danger)' },
    accent: { color: 'var(--accent)', borderColor: 'var(--accent)' },
    neutral: { color: 'var(--muted)', borderColor: 'var(--line-strong)' },
  }[tone];
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-pill border px-2 py-0.5 text-[0.62rem] font-semibold capitalize"
      style={styles}
    >
      {children}
    </span>
  );
}

function Field({ id, label, error, hint, children }) {
  return (
    <div>
      <label htmlFor={id} className="text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-muted">
        {label}
      </label>
      <div className="mt-1.5">{children}</div>
      {error ? (
        <p className="mt-1.5 text-[0.7rem] font-medium text-danger">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-[0.66rem] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

function FormError({ message }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-danger/40 bg-phbg px-3 py-2 text-[0.74rem] leading-relaxed text-phfg">
      {message}
    </p>
  );
}

function UserFormModal({ mode, user, onClose, onSaved }) {
  const isEdit = mode === 'edit';
  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    password: '',
    role: user?.role || 'user',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const update = (key) => (event) => {
    const { value } = event.target;
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: null } : prev));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;

    const nextErrors = {};
    if (form.name.trim().length < 2) nextErrors.name = 'Nama minimal 2 karakter.';
    if (!EMAIL_RE.test(form.email.trim())) nextErrors.email = 'Format email belum benar.';
    if (!isEdit && form.password.length < 6) nextErrors.password = 'Password minimal 6 karakter.';
    if (isEdit && form.password && form.password.length < 6) nextErrors.password = 'Password minimal 6 karakter.';
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    try {
      if (isEdit) {
        await api.admin.users.update(user.id, {
          name: form.name.trim(),
          email: form.email.trim(),
          role: form.role,
          ...(form.password ? { password: form.password } : {}),
        });
        onSaved(`Data ${form.name.trim()} berhasil diperbarui.`);
      } else {
        await api.admin.users.create({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          role: form.role,
        });
        onSaved(`User ${form.name.trim()} berhasil ditambahkan.`);
      }
    } catch (err) {
      if (err.fields) setErrors((prev) => ({ ...prev, ...err.fields }));
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? 'Edit User' : 'Tambah User'}
      subtitle={isEdit ? user.email : 'Akun baru langsung bisa dipakai login setelah disimpan.'}
      footer={(
        <>
          <button type="button" onClick={onClose} className={BTN.ghost}>Batal</button>
          <button type="submit" form="user-form" disabled={saving} className={BTN.primary}>
            {saving ? 'Menyimpan…' : (isEdit ? 'Simpan perubahan' : 'Tambah user')}
          </button>
        </>
      )}
    >
      <form id="user-form" onSubmit={submit} className="space-y-3.5" noValidate>
        <Field id="user-name" label="Nama lengkap" error={errors.name}>
          <input
            id="user-name"
            value={form.name}
            onChange={update('name')}
            className={inputClass(Boolean(errors.name))}
            placeholder="Nama user"
            autoComplete="off"
          />
        </Field>

        <Field id="user-email" label="Email" error={errors.email}>
          <input
            id="user-email"
            type="email"
            value={form.email}
            onChange={update('email')}
            className={inputClass(Boolean(errors.email))}
            placeholder="nama@email.com"
            autoComplete="off"
          />
        </Field>

        <Field
          id="user-password"
          label="Password"
          error={errors.password}
          hint={isEdit ? 'Kosongkan bila tidak ingin mengganti password.' : 'Minimal 6 karakter.'}
        >
          <input
            id="user-password"
            type="password"
            value={form.password}
            onChange={update('password')}
            className={inputClass(Boolean(errors.password))}
            placeholder={isEdit ? '••••••••' : 'Minimal 6 karakter'}
            autoComplete="new-password"
          />
        </Field>

        <Field id="user-role" label="Role" error={errors.role}>
          <select
            id="user-role"
            value={form.role}
            onChange={update('role')}
            className={`${inputClass(false)} appearance-none`}
          >
            <option value="user">User — akses workspace saja</option>
            <option value="admin">Admin — akses dashboard &amp; stats</option>
          </select>
        </Field>

        <FormError message={formError} />
      </form>
    </Modal>
  );
}


function ConfirmModal({ title, subtitle, confirmLabel, busyLabel = 'Memproses…', tone = 'danger', onConfirm, onClose }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const confirm = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      footer={(
        <>
          <button type="button" onClick={onClose} className={BTN.ghost}>Batal</button>
          <button type="button" onClick={confirm} disabled={saving} className={tone === 'danger' ? BTN.danger : BTN.primary}>
            {saving ? busyLabel : confirmLabel}
          </button>
        </>
      )}
    >
      <FormError message={error} />
    </Modal>
  );
}

function BanModal({ user, onClose, onSaved }) {
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const text = reason.trim();
    if (text.length < 3) {
      setFieldError('Alasan ban minimal 3 karakter agar user tahu penyebabnya.');
      return;
    }
    setSaving(true);
    setFormError(null);
    setFieldError(null);
    try {
      await api.admin.users.ban(user.id, text);
      onSaved(`${user.name} diblokir.`);
    } catch (err) {
      if (err.fields?.reason) setFieldError(err.fields.reason);
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Ban User"
      subtitle={`${user.name} · ${user.email}`}
      footer={(
        <>
          <button type="button" onClick={onClose} className={BTN.ghost}>Batal</button>
          <button type="submit" form="ban-form" disabled={saving} className={BTN.danger}>
            {saving ? 'Memblokir…' : 'Ban user'}
          </button>
        </>
      )}
    >
      <form id="ban-form" onSubmit={submit} className="space-y-3.5" noValidate>
        <p className="rounded-xl border border-line bg-surface2 px-3 py-2 text-[0.76rem] leading-relaxed text-muted">
          User yang diblokir tidak bisa login, dan token lamanya langsung ditolak. Alasan ban akan
          ditampilkan ke user saat mencoba masuk.
        </p>
        <Field id="ban-reason" label="Alasan ban" error={fieldError}>
          <textarea
            id="ban-reason"
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (fieldError) setFieldError(null);
            }}
            className={`${inputClass(Boolean(fieldError))} resize-none`}
            placeholder="Contoh: Spam permintaan berulang / melanggar aturan penggunaan."
          />
        </Field>
        <FormError message={formError} />
      </form>
    </Modal>
  );
}


function WarnModal({ user, onClose, onSaved }) {
  const [message, setMessage] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState(null);

  useEffect(() => {
    let alive = true;
    setHistoryLoading(true);
    api.admin.users.warnings(user.id)
      .then((data) => {
        if (!alive) return;
        setHistory(data.warnings || []);
        setHistoryError(null);
      })
      .catch((err) => { if (alive) setHistoryError(err.message); })
      .finally(() => { if (alive) setHistoryLoading(false); });
    return () => { alive = false; };
  }, [user.id]);

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const text = message.trim();
    if (!text) {
      setFieldError('Pesan peringatan wajib diisi.');
      return;
    }
    setSaving(true);
    setFormError(null);
    setFieldError(null);
    try {
      await api.admin.users.warn(user.id, text);
      onSaved(`Peringatan terkirim ke ${user.name}.`);
    } catch (err) {
      if (err.fields?.message) setFieldError(err.fields.message);
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Kirim Peringatan"
      subtitle={`${user.name} · ${user.email}`}
      footer={(
        <>
          <button type="button" onClick={onClose} className={BTN.ghost}>Tutup</button>
          <button type="submit" form="warn-form" disabled={saving} className={BTN.accent}>
            {saving ? 'Mengirim…' : 'Kirim peringatan'}
          </button>
        </>
      )}
    >
      <form id="warn-form" onSubmit={submit} className="space-y-3" noValidate>
        <Field id="warn-message" label="Pesan peringatan" error={fieldError}>
          <textarea
            id="warn-message"
            rows={3}
            maxLength={1000}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              if (fieldError) setFieldError(null);
            }}
            className={`${inputClass(Boolean(fieldError))} resize-none`}
            placeholder="Contoh: Mohon tidak mengirim prompt berulang dalam waktu singkat."
          />
        </Field>
        <FormError message={formError} />
      </form>

      <div className="mt-5 border-t border-line pt-4">
        <p className="text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-muted">
          Riwayat peringatan {history.length > 0 && <span className="text-fg">({history.length})</span>}
        </p>
        {historyLoading && <p className="mt-2 text-[0.74rem] text-muted">Memuat riwayat…</p>}
        {!historyLoading && historyError && <p className="mt-2 text-[0.74rem] text-danger">{historyError}</p>}
        {!historyLoading && !historyError && !history.length && (
          <p className="mt-2 text-[0.74rem] text-muted">Belum ada peringatan untuk user ini.</p>
        )}
        {!historyLoading && !historyError && history.length > 0 && (
          <ul className="mt-2 max-h-56 space-y-2 overflow-y-auto pr-1">
            {history.map((item) => (
              <li key={item.id} className="rounded-xl border border-line bg-surface2 px-3 py-2">
                <p className="whitespace-pre-wrap text-[0.78rem] leading-relaxed text-fg">{item.message}</p>
                <p className="mt-1 text-[0.64rem] text-muted">
                  {item.admin_name || 'Admin'} · {timeAgo(item.created_at)} ·{' '}
                  {item.is_read ? 'sudah dibaca' : 'belum dibaca'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}


export default function UsersTab() {
  const { user: currentUser } = useAuth();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ users: [], total: 0, page: 1, totalPages: 1, limit: PAGE_SIZE });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [modal, setModal] = useState({ type: null, user: null });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.admin.users.list({
        search: debouncedSearch,
        status,
        role,
        page,
        limit: PAGE_SIZE,
      });
      setData({
        users: res.users || [],
        total: res.total || 0,
        page: res.page || 1,
        totalPages: res.totalPages || 1,
        limit: res.limit || PAGE_SIZE,
      });
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, status, role, page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const closeModal = useCallback(() => setModal({ type: null, user: null }), []);
  const handleSaved = useCallback((message) => {
    setNotice(message);
    setModal({ type: null, user: null });
    load();
  }, [load]);

  const changeFilter = (setter) => (event) => {
    setter(event.target.value);
    setPage(1);
  };

  const users = data.users;
  const from = data.total === 0 ? 0 : (data.page - 1) * data.limit + 1;
  const to = Math.min(data.total, data.page * data.limit);

  return (
    <div className="space-y-4">
      {/* Bar filter */}
      <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <label className="sr-only" htmlFor="admin-search">Cari nama atau email</label>
            <input
              id="admin-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari nama atau email…"
              className="w-full rounded-pill border border-line bg-bg px-4 py-2 text-[0.82rem] text-fg outline-none transition placeholder:text-muted/60 focus:border-accent"
            />
          </div>
          <label className="sr-only" htmlFor="admin-status">Filter status</label>
          <select
            id="admin-status"
            value={status}
            onChange={changeFilter(setStatus)}
            className="rounded-pill border border-line bg-surface px-3.5 py-2 text-[0.78rem] text-fg outline-none transition focus:border-accent"
          >
            {STATUS_FILTERS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="admin-role">Filter role</label>
          <select
            id="admin-role"
            value={role}
            onChange={changeFilter(setRole)}
            className="rounded-pill border border-line bg-surface px-3.5 py-2 text-[0.78rem] text-fg outline-none transition focus:border-accent"
          >
            {ROLE_FILTERS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => setModal({ type: 'create', user: null })}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-pill bg-accent px-4 py-2 text-[0.78rem] font-semibold text-white shadow-card transition hover:opacity-90"
        >
          <span aria-hidden="true">+</span> Tambah User
        </button>
      </div>

      {notice && (
        <div role="status" className="rounded-card border border-ok/50 bg-surface px-4 py-2.5 text-[0.78rem] text-fg">
          {notice}
        </div>
      )}

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-danger/40 bg-surface px-4 py-3 text-[0.78rem] text-danger">
          <span>{error}</span>
          <button type="button" onClick={load} className={BTN.ghost}>Coba lagi</button>
        </div>
      )}


      {/* Tabel user */}
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-line bg-surface2 text-[0.6rem] uppercase tracking-[0.16em] text-muted">
                <th className="px-4 py-3 font-semibold">Nama</th>
                <th className="px-4 py-3 font-semibold">Email</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Dokumen</th>
                <th className="px-4 py-3 text-right font-semibold">Token AI</th>
                <th className="px-4 py-3 text-right font-semibold">Warning</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading && !users.length && [0, 1, 2].map((row) => (
                <tr key={row} className="border-b border-line/70">
                  <td colSpan={8} className="px-4 py-3">
                    <div className="h-3 w-full animate-pulse rounded-full bg-line/50" />
                  </td>
                </tr>
              ))}

              {!loading && !users.length && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-[0.82rem] text-muted">
                    Tidak ada user yang cocok dengan filter ini.
                  </td>
                </tr>
              )}

              {users.map((item) => {
                const isSelf = item.id === currentUser?.id;
                return (
                  <tr key={item.id} className="border-b border-line/70 align-top last:border-b-0 hover:bg-surface2/60">
                    <td className="px-4 py-3">
                      <p className="text-[0.82rem] font-medium text-fg">
                        {item.name}
                        {isSelf && <span className="ml-1.5 text-[0.62rem] font-normal text-muted">(Anda)</span>}
                      </p>
                      {item.status === 'banned' && item.ban_reason && (
                        <p className="mt-1 max-w-[16rem] text-[0.66rem] leading-relaxed text-danger">
                          Ban: {item.ban_reason}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[0.78rem] text-muted">{item.email}</td>
                    <td className="px-4 py-3">
                      <Badge tone={item.role === 'admin' ? 'accent' : 'neutral'}>{item.role}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={item.status === 'banned' ? 'danger' : 'ok'}>
                        {item.status === 'banned' ? 'Banned' : 'Active'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right text-[0.8rem] tabular-nums">{formatNumber(item.document_count)}</td>
                    <td className="px-4 py-3 text-right text-[0.8rem] tabular-nums">{formatNumber(item.total_tokens)}</td>
                    <td className="px-4 py-3 text-right text-[0.8rem] tabular-nums">
                      <span className={item.active_warnings ? 'font-semibold text-accent' : ''}>
                        {formatNumber(item.active_warnings)}
                      </span>
                      {item.warnings_total > item.active_warnings && (
                        <span className="ml-1 text-[0.62rem] text-muted">/ {formatNumber(item.warnings_total)}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <button type="button" className={BTN.ghost} onClick={() => setModal({ type: 'edit', user: item })}>
                          Edit
                        </button>
                        <button type="button" className={BTN.ghost} onClick={() => setModal({ type: 'warn', user: item })}>
                          Warn
                        </button>
                        {item.status === 'banned' ? (
                          <button type="button" className={BTN.ghost} onClick={() => setModal({ type: 'unban', user: item })}>
                            Unban
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={`${BTN.ghost} hover:border-danger hover:text-danger`}
                            disabled={isSelf}
                            title={isSelf ? 'Tidak bisa mem-ban diri sendiri' : 'Blokir akun'}
                            onClick={() => setModal({ type: 'ban', user: item })}
                          >
                            Ban
                          </button>
                        )}
                        <button
                          type="button"
                          className={`${BTN.ghost} hover:border-danger hover:text-danger`}
                          disabled={isSelf}
                          title={isSelf ? 'Tidak bisa menghapus akun sendiri' : 'Hapus akun'}
                          onClick={() => setModal({ type: 'delete', user: item })}
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>


        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-[0.72rem] text-muted">
          <span>{loading ? 'Memuat…' : `Menampilkan ${from}–${to} dari ${data.total} user`}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className={BTN.ghost}
              disabled={data.page <= 1 || loading}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              ← Sebelumnya
            </button>
            <span className="px-1 tabular-nums">Hal {data.page} / {data.totalPages}</span>
            <button
              type="button"
              className={BTN.ghost}
              disabled={data.page >= data.totalPages || loading}
              onClick={() => setPage((value) => Math.min(data.totalPages, value + 1))}
            >
              Berikutnya →
            </button>
          </div>
        </div>
      </div>

      {/* Modal aksi */}
      {modal.type === 'create' && (
        <UserFormModal mode="create" onClose={closeModal} onSaved={handleSaved} />
      )}

      {modal.type === 'edit' && modal.user && (
        <UserFormModal mode="edit" user={modal.user} onClose={closeModal} onSaved={handleSaved} />
      )}

      {modal.type === 'ban' && modal.user && (
        <BanModal user={modal.user} onClose={closeModal} onSaved={handleSaved} />
      )}

      {modal.type === 'warn' && modal.user && (
        <WarnModal user={modal.user} onClose={closeModal} onSaved={handleSaved} />
      )}

      {modal.type === 'unban' && modal.user && (
        <ConfirmModal
          title="Unban User"
          subtitle={`${modal.user.name} · ${modal.user.email} — akun akan aktif kembali dan bisa login seperti biasa.`}
          confirmLabel="Buka blokir"
          busyLabel="Membuka…"
          tone="primary"
          onClose={closeModal}
          onConfirm={async () => {
            await api.admin.users.unban(modal.user.id);
            handleSaved(`Blokir ${modal.user.name} sudah dibuka.`);
          }}
        />
      )}

      {modal.type === 'delete' && modal.user && (
        <ConfirmModal
          title="Hapus User"
          subtitle={`${modal.user.name} · ${modal.user.email}. Riwayat dokumen, sesi, dan peringatan ikut terhapus permanen.`}
          confirmLabel="Hapus permanen"
          busyLabel="Menghapus…"
          onClose={closeModal}
          onConfirm={async () => {
            await api.admin.users.remove(modal.user.id);
            handleSaved(`User ${modal.user.name} sudah dihapus.`);
          }}
        />
      )}
    </div>
  );
}
