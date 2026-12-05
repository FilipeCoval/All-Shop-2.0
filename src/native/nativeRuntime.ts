import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

const STORE_ORIGIN = 'https://www.all-shop.net';
const NATIVE_RESUME_EVENT = 'allshop:native-resume';

export const NATIVE_UPDATE_EVENT = 'allshop:native-update';
export const NATIVE_UPDATE_PROGRESS_EVENT = 'allshop:native-update-progress';
export const isNativeAllShopApp = Capacitor.isNativePlatform();

export interface NativeUpdateInfo {
  available: boolean;
  availableVersionCode?: number;
  priority: number;
  stalenessDays?: number;
  flexibleAllowed: boolean;
  immediateAllowed: boolean;
  downloaded: boolean;
}

interface NativeUpdateProgress {
  status: number;
  bytesDownloaded: number;
  totalBytes: number;
  downloaded: boolean;
}

interface AppUpdatePlugin {
  checkUpdate(): Promise<NativeUpdateInfo>;
  startUpdate(options: { mode: 'FLEXIBLE' | 'IMMEDIATE' }): Promise<{ started: boolean }>;
  completeUpdate(): Promise<void>;
  addListener(
    eventName: 'downloadState',
    listener: (state: NativeUpdateProgress) => void,
  ): Promise<{ remove(): Promise<void> }>;
}

const AppUpdate = registerPlugin<AppUpdatePlugin>('AppUpdate');
let initialized = false;

const nativeRemoteUrl = (value: string) => {
  if (!value.startsWith('/api/')) return value;
  return `${STORE_ORIGIN}${value}`;
};

function installNativeApiBridge() {
  const nativeWindow = window as Window & { __allShopNativeFetchInstalled?: boolean };
  if (nativeWindow.__allShopNativeFetchInstalled) return;
  nativeWindow.__allShopNativeFetchInstalled = true;

  const originalFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string') return originalFetch(nativeRemoteUrl(input), init);
    if (input instanceof URL) return originalFetch(new URL(nativeRemoteUrl(`${input.pathname}${input.search}${input.hash}`), input.origin), init);
    return originalFetch(input, init);
  }) as typeof window.fetch;
}

function restoreNativeRoute(url: string) {
  try {
    const incoming = new URL(url);
    if (!['all-shop.net', 'www.all-shop.net'].includes(incoming.hostname)) return;

    const productMatch = incoming.pathname.match(/^\/(?:p|product)\/([^/]+)/);
    if (productMatch?.[1]) {
      window.location.hash = `#product/${productMatch[1]}`;
      return;
    }

    if (incoming.hash) window.location.hash = incoming.hash;
  } catch {
    // Um link externo inválido nunca deve impedir a aplicação de abrir.
  }
}

export function initializeNativeRuntime() {
  if (!isNativeAllShopApp || initialized) return;
  initialized = true;
  installNativeApiBridge();

  void StatusBar.setOverlaysWebView({ overlay: false });
  void StatusBar.setBackgroundColor({ color: '#071427' });
  void StatusBar.setStyle({ style: Style.Light });

  void App.addListener('appUrlOpen', ({ url }) => restoreNativeRoute(url));
  void App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) window.dispatchEvent(new CustomEvent(NATIVE_RESUME_EVENT));
  });

  void AppUpdate.addListener('downloadState', (state) => {
    window.dispatchEvent(new CustomEvent(NATIVE_UPDATE_PROGRESS_EVENT, { detail: state }));
  });
}

export async function notifyNativeAppReady() {
  if (!isNativeAllShopApp) return;
  await SplashScreen.hide();
}

export async function checkForNativeUpdate() {
  if (!isNativeAllShopApp) return null;
  const info = await AppUpdate.checkUpdate();
  if (info.available || info.downloaded) {
    window.dispatchEvent(new CustomEvent(NATIVE_UPDATE_EVENT, { detail: info }));
  }
  return info;
}

export async function startNativeUpdate(mode: 'FLEXIBLE' | 'IMMEDIATE') {
  if (!isNativeAllShopApp) return false;
  const result = await AppUpdate.startUpdate({ mode });
  return result.started;
}

export async function completeNativeUpdate() {
  if (!isNativeAllShopApp) return;
  await AppUpdate.completeUpdate();
}
