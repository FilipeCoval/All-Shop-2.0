import React from 'react';
import { createRoot } from 'react-dom/client';
import { AdminDashboard } from '../src/features/admin/AdminDashboard';
import '../src/styles/admin3.css';

const tickets = [1, 2].map(n => ({ id: `test-ticket-${n}`, customerName: `Cliente de teste ${n}`, customerEmail: `cliente${n}@example.invalid`, subject: n === 1 ? 'Pedido de troca · Encomenda AS-123456' : 'Ajuda com configuração', category: 'Assistência', orderId: 'AS-123456', status: 'Aberto', priority: 'Média', description: 'Quero trocar este artigo. Como podemos tratar da situação?', createdAt: '2026-12-11T09:00:00Z', updatedAt: '2026-12-11T09:00:00Z', messages: [] as any[], unreadAdmin: false }));
const listeners = new Set<{ id: string; next: (snapshot: any) => void }>();
const state: any = { products: [], reviews: [], lots: [], reservations: [], orders: [], users: [], coupons: [], tickets, imports: [], requests: [], categories: [], audit: [], stockAlerts: [], afterSales: [] };
const publish = () => listeners.forEach(l => l.next({ id: l.id, exists: () => true, data: () => structuredClone(tickets.find(t => t.id === l.id)) }));
(window as any).__supportTest = {
  state, calls: [] as any[], delay: 0, failNext: false, listenerCount: () => listeners.size,
  snapshot: async () => { await new Promise(r => setTimeout(r, 25)); return structuredClone(state); },
  subscribe: (next: (tickets: any[]) => void) => { (window as any).__supportTest.listNext = next; return () => {}; },
  listen: (ref: any, next: any) => { const l = { id: ref.id, next }; listeners.add(l); queueMicrotask(publish); return () => { listeners.delete(l); }; },
  call: async (name: string, args: any[]) => {
    (window as any).__supportTest.calls.push({ name, args });
    await new Promise(r => setTimeout(r, (window as any).__supportTest.delay));
    if ((window as any).__supportTest.failNext) { (window as any).__supportTest.failNext = false; throw new Error('Falha de teste ao guardar.'); }
    if (name === 'loadAfterSales') return { cases: [] };
    if (name === 'updateSupportTicket') {
      const ticket = tickets.find(t => t.id === args[0])!;
      ticket.status = args[1]; ticket.priority = args[2]; ticket.updatedAt = new Date().toISOString();
      if (args[3]) ticket.messages.push({ id: `reply-${ticket.messages.length}`, role: 'admin', text: args[3], timestamp: ticket.updatedAt });
      publish(); (window as any).__supportTest.listNext?.(structuredClone(tickets));
    }
    return { success: true };
  },
};
if (location.search.includes('dark')) document.documentElement.classList.add('dark');
createRoot(document.getElementById('root')!).render(<AdminDashboard email="admin@example.invalid" isDarkMode={location.search.includes('dark')} onLogout={async () => {}} onToggleDarkMode={() => document.documentElement.classList.toggle('dark')} />);
