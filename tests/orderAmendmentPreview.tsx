import React from 'react';
import { createRoot } from 'react-dom/client';
import OrderAmendmentModal from '../components/OrderAmendmentModal';
import '../src/index.css';
if (location.search.includes('dark')) document.documentElement.classList.add('dark');
createRoot(document.getElementById('root')!).render(<OrderAmendmentModal order={{ id: 'AS-123456', status: 'Pago', total: 12, items: [{ productId: 1, name: 'Filamento original', price: 12, quantity: 1 }], shippingInfo: {} } as any} products={[{ id: 2, name: 'Novo filamento', category: 'Impressão 3D', image: '/brand/all-shop-icon-192.png', price: 14, stock: 3 }, { id: 3, name: 'Cabo de teste', category: 'Acessórios', price: 2, stock: 3, variants: [{ name: 'Preto', price: 2, stock: 2 }, { name: 'Branco', price: 3, stock: 1 }, { name: 'Azul', price: 4, stock: 0 }] }] as any} onClose={() => { document.title = 'Concluído'; }} />);
