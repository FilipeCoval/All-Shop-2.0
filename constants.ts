
import { Product } from './types';

export const STORE_NAME = "All-Shop";
export const STORE_ADDRESS = {
    senderName: "Rodrigo Monteiro",
    street: "Rua central, n82",
    zip: "2430-017",
    city: "Garcia/Marinha Grande",
    country: "Portugal"
};
export const CURRENCY = "EUR";

// URL OFICIAL DA LOJA
export const PUBLIC_URL = "https://www.all-shop.net";
// NOVO DOMÍNIO DEDICADO À PARTILHA
export const SHARE_URL = "https://share.all-shop.net";

// IDENTIDADE VISUAL OFICIAL
// URLs absolutas permitem reutilizar a mesma marca na loja, impressão,
// notificações e serviços externos como Telegram e notificações push.
export const LOGO_URL = "/brand/all-shop-logo.png";
export const LOGO_DARK_URL = "/brand/all-shop-logo-dark.png";
export const LOGO_ICON_URL = "/brand/all-shop-icon-192.png";
export const LOGO_BADGE_URL = "/brand/all-shop-badge-96.png";
export const LOGO_SHARE_URL = `${PUBLIC_URL}/brand/all-shop-share-1200x630.png`;

export const SELLER_PHONE = "351933865907"; 
export const TELEGRAM_LINK = "https://telegram.me/+EEj0ObcKXzJmNjc8"; 
export const TELEGRAM_BOT_TOKEN = "8486202340:AAEny5gLzHm_obmJmPLeGKyNcjIePR3OBYs";
export const TELEGRAM_CHAT_ID = "-1003494194252"; 

// --- DADOS DA ASSISTENTE IA ---
export const BOT_NAME = "Rofi";
export const BOT_AVATAR_URL = "https://firebasestorage.googleapis.com/v0/b/allshop-store-70851.firebasestorage.app/o/profile_pictures%2FMascote%20rob%C3%B4%20futurista%20da%20All%20Shop.png?alt=media&token=43e3cbc4-215a-409f-8a48-db4e48e00a72";

/**
 * IMPORTANTE: Lista de emails com permissão de administrador.
 */
export const ADMIN_EMAILS = [
  "filipe_coval_90@hotmail.com",
  "filipecoval90@gmail.com",
  "mcpoleca@gmail.com"
];

export const getAdminDisplayName = (email: string | null | undefined): string => {
  if (!email) return 'Gestor';
  const cleanEmail = email.trim().toLowerCase();
  if (cleanEmail === 'filipecoval90@gmail.com' || cleanEmail === 'filipe_coval_90@hotmail.com') return 'Admin1';
  if (cleanEmail === 'mcpoleca@gmail.com') return 'Admin2';
  
  if (cleanEmail.includes('@')) {
      const name = cleanEmail.split('@')[0];
      return name.charAt(0).toUpperCase() + name.slice(1);
  }
  return email;
};

export const sanitizeNote = (note: string | null | undefined): string => {
  if (!note) return '';
  let sanitized = note;
  ADMIN_EMAILS.forEach(email => {
    const displayName = getAdminDisplayName(email);
    // Substituir ocorrências exatas do email pelo nome de exibição
    const regex = new RegExp(email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    sanitized = sanitized.replace(regex, displayName);
  });
  return sanitized;
};

export const PRODUCT_CATEGORIES = [
  "TV & Streaming",
  "Cabos",
  "Acessórios",
  "Audio",
  "Adaptadores",
  "Outros"
];

export const LOYALTY_TIERS = {
    BRONZE: { threshold: 0, multiplier: 1, label: 'Bronze' },
    SILVER: { threshold: 250, multiplier: 1.25, label: 'Prata' },
    GOLD: { threshold: 600, multiplier: 1.5, label: 'Ouro' }
};

export const LOYALTY_REWARDS = [
    { id: 'vouch_2', title: 'Vale de 2€', value: 2, cost: 200, minPurchase: 10 },
    { id: 'vouch_5', title: 'Vale de 5€', value: 5, cost: 500, minPurchase: 20 },
    { id: 'vouch_10', title: 'Vale de 10€', value: 10, cost: 1000, minPurchase: 50 },
    { id: 'vouch_25', title: 'Vale de 25€', value: 25, cost: 2500, minPurchase: 100 },
];

// LISTA LIMPA: Os produtos antigos foram removidos para evitar confusão.
// A loja carrega tudo da Firebase.
export const INITIAL_PRODUCTS: Product[] = [
    {
        id: 1,
        name: "Produto de Demonstração 1",
        category: "Acessórios",
        price: 19.99,
        image: "https://via.placeholder.com/300?text=Produto+1",
        description: "Este é um produto de demonstração, carregado automaticamente devido a falha na ligação à base de dados.",
        stock: 5,
        features: ["Qualidade superior", "Design moderno"],
        isPremium: false
    },
    {
        id: 2,
        name: "Produto de Demonstração 2",
        category: "Audio",
        price: 49.90,
        image: "https://via.placeholder.com/300?text=Produto+2",
        description: "Outro produto de demonstração para garantir o funcionamento do catálogo.",
        stock: 12,
        features: ["Som imersivo", "Bluetooth 5.0"],
        isPremium: true
    }
];
