export function watchStoreUpdates(registration: ServiceWorkerRegistration, options: {
  standalone: () => boolean;
  updateAvailable: (apply: () => Promise<void>) => void;
  offlineReady: () => void;
  reload: () => void;
  workers: Pick<ServiceWorkerContainer, 'addEventListener'>;
}) {
  const exposeWaiting = () => {
    if (!registration.waiting || !options.standalone()) return;
    options.updateAvailable(async () => {
      const waiting = registration.waiting;
      if (!waiting) return;
      options.workers.addEventListener('controllerchange', options.reload, { once: true });
      waiting.postMessage({ type: 'SKIP_WAITING' });
    });
  };
  exposeWaiting();
  registration.addEventListener('updatefound', () => {
    const installing = registration.installing;
    if (!installing) return;
    installing.addEventListener('statechange', () => {
      if (installing.state !== 'installed') return;
      if (registration.waiting) exposeWaiting();
      else options.offlineReady();
    });
  });
}
