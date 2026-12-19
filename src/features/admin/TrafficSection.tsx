import { useEffect, useState } from 'react';
import { Activity, ArrowRight, Monitor, RefreshCw, Smartphone, UsersRound } from 'lucide-react';
import { loadTrafficSummary } from './adminMutations';

type TrafficSummary = {
  sampledAt: string;
  online: number;
  devices: { mobile: number; desktop: number };
  today: { visits: number; visitors: number };
  lastSevenDays: { visits: number; visitors: number };
  lastThirtyDays: { visits: number; visitors: number };
  days: Array<{ date: string; visits: number; visitors: number }>;
};

const numeric = (value: unknown) => Math.max(0, Number(value) || 0);
const readSummary = (raw: Record<string, unknown>): TrafficSummary => {
  const devices = raw.devices as Record<string, unknown> | undefined;
  const today = raw.today as Record<string, unknown> | undefined;
  const lastSevenDays = raw.lastSevenDays as Record<string, unknown> | undefined;
  const lastThirtyDays = raw.lastThirtyDays as Record<string, unknown> | undefined;
  const days = Array.isArray(raw.days) ? raw.days as Array<Record<string, unknown>> : [];
  return {
    sampledAt: String(raw.sampledAt || ''), online: numeric(raw.online),
    devices: { mobile: numeric(devices?.mobile), desktop: numeric(devices?.desktop) },
    today: { visits: numeric(today?.visits), visitors: numeric(today?.visitors) },
    lastSevenDays: { visits: numeric(lastSevenDays?.visits), visitors: numeric(lastSevenDays?.visitors) },
    lastThirtyDays: { visits: numeric(lastThirtyDays?.visits), visitors: numeric(lastThirtyDays?.visitors) },
    days: days.filter((day) => typeof day.date === 'string').map((day) => ({ date: String(day.date), visits: numeric(day.visits), visitors: numeric(day.visitors) })),
  };
};

export function TrafficSection({ compact = false, onOpen }: { compact?: boolean; onOpen?: () => void }) {
  const [summary, setSummary] = useState<TrafficSummary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    if (document.visibilityState !== 'visible') return;
    setBusy(true);
    try { setSummary(readSummary(await loadTrafficSummary())); setError(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível carregar as visitas.'); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 30_000);
    const whenVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', whenVisible);
    return () => { window.clearInterval(interval); document.removeEventListener('visibilitychange', whenVisible); };
  }, []);

  if (compact) return <button type="button" className="traffic-compact" onClick={onOpen} aria-label="Abrir estatísticas de visitantes"><span className="traffic-live-dot"/><span><strong>{summary ? summary.online : '—'} online agora</strong><small>{summary ? `${summary.today.visits} visitas hoje · ${summary.today.visitors} visitantes` : error || 'A carregar visitas…'}</small></span><ArrowRight /></button>;

  const chartDays = summary?.days.slice(-14) ?? [];
  const maxVisits = Math.max(1, ...chartDays.map((day) => day.visits));
  return <section className="traffic-dashboard">
    <header className="traffic-heading"><div><p className="eyebrow">Acompanhamento ao vivo</p><h2>Visitantes da loja</h2><p>Contagem aproximada das sessões da loja. Não recolhemos nomes, IPs nem páginas individuais para este painel.</p></div><button type="button" className="refresh-button" onClick={() => void refresh()} disabled={busy}><RefreshCw className={busy ? 'spin' : ''}/> Atualizar</button></header>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="traffic-metrics">
      <article><Activity/><span>Online agora</span><strong>{summary ? summary.online : '—'}</strong><small>Ativos nos últimos 2,5 minutos</small></article>
      <article><UsersRound/><span>Visitantes hoje</span><strong>{summary ? summary.today.visitors : '—'}</strong><small>Navegadores distintos estimados</small></article>
      <article><RefreshCw/><span>Visitas hoje</span><strong>{summary ? summary.today.visits : '—'}</strong><small>Sessões, incluindo regressos</small></article>
      <article><Activity/><span>Últimos 7 dias</span><strong>{summary ? summary.lastSevenDays.visits : '—'}</strong><small>Visitas acumuladas</small></article>
      <article><Activity/><span>Últimos 30 dias</span><strong>{summary ? summary.lastThirtyDays.visits : '—'}</strong><small>Visitas acumuladas</small></article>
    </div>
    <div className="traffic-panels"><article className="admin-panel traffic-chart"><header><div><h2>Visitas por dia</h2><p>Últimos 14 dias com dados disponíveis</p></div></header>{chartDays.length ? <div className="traffic-bars" role="img" aria-label="Gráfico de visitas por dia">{chartDays.map((day) => <div key={day.date} title={`${day.date}: ${day.visits} visitas, ${day.visitors} visitantes`}><span><i style={{ height: `${Math.max(4, day.visits / maxVisits * 100)}%` }}/></span><b>{day.visits}</b><small>{day.date.slice(5)}</small></div>)}</div> : <p className="empty-inline">A contagem começa com as próximas visitas. Ainda não há histórico suficiente.</p>}</article>
      <article className="admin-panel traffic-devices"><header><div><h2>Dispositivos online</h2><p>Estimativa dos visitantes ativos agora</p></div></header><div><span><Smartphone /> Telemóvel <strong>{summary?.devices.mobile ?? '—'}</strong></span><span><Monitor /> Computador <strong>{summary?.devices.desktop ?? '—'}</strong></span></div><p>Um visitante pode abrir vários separadores; a presença é contada por navegador, não por separador. Bloqueadores de rastreio e bots podem afetar os valores.</p></article></div>
    {summary?.sampledAt && <p className="traffic-updated">Atualizado às {new Date(summary.sampledAt).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}. Atualização automática a cada 30 segundos.</p>}
  </section>;
}
