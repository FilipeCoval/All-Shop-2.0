import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import CheckoutAddressFields from '../components/CheckoutAddressFields';
import '../src/index.css';

function Preview() {
  const [address, setAddress] = useState({ zip: '', city: '', street: '', doorNumber: '', addressExtra: '' });
  return <main className="mx-auto max-w-md p-4 bg-white dark:bg-slate-900">
    <CheckoutAddressFields value={address} onChange={patch => setAddress(previous => ({ ...previous, ...patch }))} />
    <output data-testid="address-value" className="sr-only">{JSON.stringify(address)}</output>
  </main>;
}
if (location.search.includes('dark')) document.documentElement.classList.add('dark');
createRoot(document.getElementById('root')!).render(<Preview />);
