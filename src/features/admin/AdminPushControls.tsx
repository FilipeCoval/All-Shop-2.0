import { BellOff, BellRing, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { requestPushPermission, subscribeForegroundPush, pushPermission, showForegroundPush } from '../../../services/firebaseConfig';
import { registerAdminPushToken } from './adminMutations';

type PushState = 'idle' | 'enabling' | 'active' | 'blocked' | 'unsupported' | 'error';

const notificationPermission = () => pushPermission();

export function AdminPushControls() {
  const [state, setState] = useState<PushState>(() => {
    const permission = notificationPermission();
    if (permission === 'unsupported' || permission === 'install') return 'unsupported';
    if (permission === 'denied') return 'blocked';
    return permission === 'granted' ? 'enabling' : 'idle';
  });
  const [detail, setDetail] = useState('');

  const activate = async (silent = false) => {
    if (!silent) setState('enabling');
    try {
      const token = await requestPushPermission({ prompt: !silent });
      if (!token) {
        setState(notificationPermission() === 'denied' ? 'blocked' : silent ? 'idle' : 'error');
        return;
      }
      await registerAdminPushToken(token);
      setState('active');
    } catch (error) {
      setDetail(error instanceof Error ? error.message : 'Não foi possível registar este aparelho.');
      setState(notificationPermission() === 'denied' ? 'blocked' : 'error');
    }
  };

  useEffect(() => {
    if (['granted', 'native'].includes(notificationPermission())) void activate(true);
  // O registo automático só deve correr quando o controlo entra no ecrã.
  // eslint-disable-next-line react-hooks/exhaustive-deps
    const refresh = () => { if (['granted', 'native'].includes(notificationPermission())) void activate(true); };
    window.addEventListener('focus', refresh);
    window.addEventListener('allshop:native-resume', refresh);
    return () => { window.removeEventListener('focus', refresh); window.removeEventListener('allshop:native-resume', refresh); };
  }, []);

  useEffect(() => subscribeForegroundPush((payload) => {
    window.dispatchEvent(new CustomEvent('allshop-admin-push', { detail: payload.data ?? {} }));
    void showForegroundPush(payload).catch(() => {});
  }), []);

  if (state === 'unsupported') return <button className="admin-pwa-control" type="button" onClick={() => window.alert('No iPhone/iPad, use iOS 16.4 ou posterior, adicione a All-Shop ao ecrã principal e ative os alertas dentro da PWA instalada. No computador, permita notificações no navegador e no sistema.')}><BellOff /><span>Como ativar alertas</span></button>;
  if (state === 'active') return <span className="admin-pwa-control push-active" role="status" title="Este dispositivo está registado. Teste os seus aparelhos em Marketing → Só administradores."><BellRing aria-hidden="true" /><span>Alertas ativos</span></span>;
  if (state === 'blocked') return <button className="admin-pwa-control push-blocked" type="button" title="As notificações estão bloqueadas nas definições deste navegador." onClick={() => window.alert('Abra as definições deste site no navegador e permita Notificações. Depois volte a abrir a PWA Admin.')}><BellOff aria-hidden="true" /><span>Alertas bloqueados</span></button>;

  return <button className={`admin-pwa-control push-enable${state === 'error' ? ' push-error' : ''}`} type="button" disabled={state === 'enabling'} onClick={() => void activate()} title={state === 'error' ? detail || 'Não foi possível ativar. Toque para tentar novamente.' : 'Receber alertas de novas encomendas neste aparelho.'}>
    {state === 'enabling' ? <LoaderCircle className="spin" aria-hidden="true" /> : <BellRing aria-hidden="true" />}
    <span>{state === 'enabling' ? 'A ativar…' : state === 'error' ? 'Tentar alertas' : 'Ativar alertas'}</span>
  </button>;
}
