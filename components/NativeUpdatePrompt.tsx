import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, ShieldAlert, X } from 'lucide-react';
import {
  checkForNativeUpdate,
  completeNativeUpdate,
  isNativeAllShopApp,
  NATIVE_UPDATE_EVENT,
  NATIVE_UPDATE_PROGRESS_EVENT,
  NativeUpdateInfo,
  startNativeUpdate,
} from '../src/native/nativeRuntime';

type Progress = { downloaded?: boolean; bytesDownloaded?: number; totalBytes?: number };

export default function NativeUpdatePrompt() {
  const [update, setUpdate] = useState<NativeUpdateInfo | null>(null);
  const [progress, setProgress] = useState<Progress>({});
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isNativeAllShopApp) return;
    const onUpdate = (event: Event) => setUpdate((event as CustomEvent<NativeUpdateInfo>).detail);
    const onProgress = (event: Event) => setProgress((event as CustomEvent<Progress>).detail);
    window.addEventListener(NATIVE_UPDATE_EVENT, onUpdate);
    window.addEventListener(NATIVE_UPDATE_PROGRESS_EVENT, onProgress);
    const timer = window.setTimeout(() => void checkForNativeUpdate().catch(() => undefined), 1600);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(NATIVE_UPDATE_EVENT, onUpdate);
      window.removeEventListener(NATIVE_UPDATE_PROGRESS_EVENT, onProgress);
    };
  }, []);

  if (!isNativeAllShopApp || !update || dismissed) return null;

  const downloaded = update.downloaded || progress.downloaded;
  const immediate = update.priority >= 4 && update.immediateAllowed;
  const percent = progress.totalBytes
    ? Math.min(100, Math.round(((progress.bytesDownloaded || 0) / progress.totalBytes) * 100))
    : 0;

  const begin = async () => {
    setBusy(true);
    setError('');
    try {
      await startNativeUpdate(immediate ? 'IMMEDIATE' : 'FLEXIBLE');
    } catch {
      setError('Não foi possível iniciar a atualização. Tente novamente dentro de momentos.');
    } finally {
      setBusy(false);
    }
  };

  const install = async () => {
    setBusy(true);
    setError('');
    try {
      await completeNativeUpdate();
    } catch {
      setError('A atualização foi descarregada, mas não foi possível reiniciar a aplicação.');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-slate-950/60 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Atualização da All-Shop">
      <section className="w-full max-w-md rounded-3xl border border-orange-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start gap-4">
          <div className="rounded-2xl bg-orange-100 p-3 text-orange-600 dark:bg-orange-950/60">
            {immediate ? <ShieldAlert size={27} /> : <RefreshCw size={27} />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-black text-slate-950 dark:text-white">Nova versão disponível</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {immediate
                ? 'Esta atualização é necessária para continuar a usar a All-Shop em segurança.'
                : downloaded
                  ? 'A atualização está pronta. Reinicie para concluir a instalação.'
                  : 'Atualizámos a All-Shop com melhorias e correções.'}
            </p>
          </div>
          {!immediate && !downloaded && <button className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => setDismissed(true)} aria-label="Atualizar mais tarde"><X size={20} /></button>}
        </div>

        {percent > 0 && !downloaded && <div className="mt-5"><div className="mb-1 flex justify-between text-xs font-bold text-slate-500"><span>A descarregar</span><span>{percent}%</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className="h-full rounded-full bg-orange-500 transition-all" style={{ width: `${percent}%` }} /></div></div>}
        {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}

        <div className="mt-5 flex gap-3">
          {!immediate && !downloaded && <button className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300" onClick={() => setDismissed(true)}>Mais tarde</button>}
          <button className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 text-sm font-black text-white shadow-lg shadow-orange-500/20 disabled:opacity-60" disabled={busy} onClick={() => void (downloaded ? install() : begin())}>
            {downloaded ? <RefreshCw size={18} /> : <Download size={18} />}
            {busy ? 'A preparar…' : downloaded ? 'Reiniciar e instalar' : 'Atualizar'}
          </button>
        </div>
      </section>
    </div>
  );
}
