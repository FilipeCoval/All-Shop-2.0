import React from 'react';
import { createRoot } from 'react-dom/client';
import { IzigoShippingPanel } from '../src/features/admin/IzigoShippingPanel';
import '../src/styles/admin3.css';
Object.assign(window, { calls: [], job: null, failOnce: true });
createRoot(document.getElementById('root')!).render(<IzigoShippingPanel order={{ id: 'TEST', status: 'Pago', shippingInfo: {} }} estimatedWeight={2} />);
