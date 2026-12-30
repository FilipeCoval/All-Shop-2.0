import React from 'react';
import { createRoot } from 'react-dom/client';
import { IzigoShippingPanel } from '../src/features/admin/IzigoShippingPanel';
import { IzigoShipmentsSection } from '../src/features/admin/IzigoShipmentsSection';
import '../src/styles/admin3.css';
Object.assign(window, { calls: [], job: null, failOnce: true, izigoJobs: [1, 2].map(index => ({ id: `test_AS-MANAGED-${index}`, orderId: `AS-MANAGED-${index}`, mode: 'test', source: 'order', recipientName: 'Cliente de teste', city: 'Lisboa', weight: 2, volumes: 1, shipment: { id: `demo${index}`, numero_envio: `DEMO-${index}`, transportadora: 'CTT', estado: 'pendente', recolha: 'depois' } })) });
createRoot(document.getElementById('root')!).render(new URLSearchParams(location.search).has('management')
  ? <IzigoShipmentsSection orders={[]} onOrder={() => {}} />
  : <IzigoShippingPanel order={{ id: 'TEST', status: 'Pago', shippingInfo: { name: 'Cliente de teste', street: 'Rua de Testes', doorNumber: '1', zip: '1250-146', city: 'Lisboa', phone: '912345678' } }} estimatedWeight={2} />);
