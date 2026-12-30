import { useEffect, useState } from 'react';

/** Fast loads stay silent; only prolonged waits or genuine failures need text. */
export function LoadingNotice({ pending = false, error = null, message = 'Estamos a carregar os produtos…' }: {
  pending?: boolean; error?: string | null; message?: string;
}) {
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    setDelayed(false);
    if (!pending) return;
    const timer = window.setTimeout(() => setDelayed(true), 3000);
    return () => window.clearTimeout(timer);
  }, [pending]);
  if (!error && (!pending || !delayed)) return null;
  return <p role="status" className="mx-auto max-w-6xl px-4 py-6 text-sm text-gray-600 dark:text-slate-300">
    {error || message}{error && <> <button type="button" className="font-semibold text-primary underline" onClick={() => window.location.reload()}>Tentar novamente</button></>}
  </p>;
}
