import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getApp } from 'firebase/app';
import { connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, type User } from 'firebase/auth';
import { auth } from '../src/lib/firebase';
import { izigoOperation } from '../src/features/admin/adminMutations';
import { IzigoShippingPanel } from '../src/features/admin/IzigoShippingPanel';
import { IzigoShipmentsSection } from '../src/features/admin/IzigoShipmentsSection';
import '../src/styles/admin3.css';

if (!auth || getApp().options.projectId !== 'demo-allshop-izigo' || location.hostname !== '127.0.0.1') throw Error('This fixture requires the isolated local demo project.');
connectAuthEmulator(auth, 'http://127.0.0.1:9299', { disableWarnings: true });
const orderId = new URLSearchParams(location.search).get('order') || '';
const management = new URLSearchParams(location.search).has('management');
Object.assign(window, { izigoSession: { repeatCreate: () => izigoOperation(orderId, 'create'), read: () => izigoOperation(orderId, 'load') } });
function AuthenticatedPreview() {
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  useEffect(() => onAuthStateChanged(auth!, setUser), []);
  return <main className="admin-detail-body" style={{ padding: 20, maxWidth: 560 }}>
    <h1>Validação IziGO local</h1>
    <p>Firebase emulado · API IziGO sandbox · Dados fictícios</p>
    {user ? <><p role="status">Sessão autenticada: {user.email}</p>{management ? <IzigoShipmentsSection orders={[]} onOrder={() => {}} /> : <IzigoShippingPanel order={{ id: orderId, status: 'Pago', shippingInfo: {} }} estimatedWeight={2.5} />}</>
      : <form onSubmit={async (event) => { event.preventDefault(); try { await signInWithEmailAndPassword(auth!, email, password); } catch { setError('Não foi possível iniciar sessão.'); } }}>
        <label>E-mail de testes<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label>Palavra-passe de testes<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <button type="submit">Entrar no ambiente local</button>{error && <p role="alert">{error}</p>}
      </form>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<AuthenticatedPreview />);
