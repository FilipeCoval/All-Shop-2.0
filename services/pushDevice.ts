import type { Auth } from 'firebase/auth';

let epoch = 0;
export const pushRegistrationEpoch = () => epoch;

const deviceId = () => {
  let id = localStorage.getItem('allshop-push-installation');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('allshop-push-installation', id); }
  return id;
};

export async function registerPushDevice(auth: Auth, token: string, platform: 'web' | 'android') {
  const user = auth.currentUser;
  if (!user) return;
  const response = await fetch('/api/admin?resource=push-devices', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify({ action: 'register', deviceId: deviceId(), token, platform }),
  });
  if (!response.ok) throw new Error('Não foi possível guardar este dispositivo. Tente novamente.');
}

export async function unregisterPushDevice(auth: Auth) {
  epoch += 1; // Cancel token requests still resolving during logout.
  const user = auth.currentUser;
  const id = localStorage.getItem('allshop-push-installation');
  if (!user || !id) return;
  const response = await fetch('/api/admin?resource=push-devices', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify({ action: 'unregister', deviceId: id }),
  });
  if (!response.ok) throw new Error('Não foi possível desligar as notificações deste dispositivo. Tente novamente antes de sair.');
}
