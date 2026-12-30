export function watchStoreUpdates(registration: ServiceWorkerRegistration, options: {
  standalone: () => boolean;
  updateAvailable: (apply: () => Promise<void>) => void;
  offlineReady: () => void;
  reload: () => void;
  workers: Pick<ServiceWorkerContainer, 'addEventListener'>;
}) {
  const exposeWaiting = () => {
    if (!registration.waiting) return;
    options.updateAvailable(async () => {
      const waiting = registration.waiting;
      if (!waiting) return;
      // The worker activates automatically and navigates its clients. Do not
      // race it with a second controllerchange reload.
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
