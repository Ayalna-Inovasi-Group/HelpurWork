import { useSearchParams } from 'react-router-dom';
import UsersTab from '../components/admin/UsersTab.jsx';
import UsageTab from '../components/admin/UsageTab.jsx';
import ServerTab from '../components/admin/ServerTab.jsx';
import GuardrailTab from '../components/admin/GuardrailTab.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const TABS = [
  { key: 'users', label: 'Manajemen User' },
  { key: 'guardrails', label: 'Log Guardrail / Pelanggaran' },
  { key: 'usage', label: 'Usage AI Statistic' },
  { key: 'server', label: 'Server Stats' },
];

export default function Admin() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const active = TABS.some((tab) => tab.key === requested) ? requested : 'users';

  const setTab = (key) => {
    const next = new URLSearchParams(params);
    if (key === 'users') next.delete('tab');
    else next.set('tab', key);
    setParams(next, { replace: true });
  };

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 py-8 sm:px-6 lg:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[0.62rem] font-semibold uppercase tracking-[0.24em] text-accent">Admin</p>
          <h1 className="mt-2 text-[2.05rem] leading-tight sm:text-[2.4rem]">Dashboard Admin</h1>
          <p className="mt-2 max-w-xl text-[0.86rem] leading-relaxed text-muted">
            Kelola akun, kirim peringatan atau blokir, dan pantau pemakaian AI. Masuk sebagai{' '}
            <span className="font-medium text-fg">{user?.name}</span>.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-pill border border-line bg-surface px-3 py-1.5 text-[0.68rem] text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden="true" />
          role admin aktif
        </div>
      </div>

      <div
        className="mt-7 flex w-fit max-w-full flex-wrap items-center gap-1.5 rounded-card border border-line bg-surface p-1.5 shadow-card sm:rounded-pill"
        role="tablist"
        aria-label="Bagian dashboard admin"
      >
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active === tab.key}
            onClick={() => setTab(tab.key)}
            className={`rounded-pill px-3.5 py-2 text-[0.78rem] font-medium transition ${
              active === tab.key ? 'bg-primary text-primaryfg' : 'text-muted hover:text-fg'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {active === 'users' && <UsersTab />}
        {active === 'guardrails' && <GuardrailTab />}
        {active === 'usage' && <UsageTab />}
        {active === 'server' && <ServerTab />}
      </div>
    </div>
  );
}
