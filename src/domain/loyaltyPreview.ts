/** Pure loyalty prototype. Amounts are integer cents/hundredths of AllCoins.
 * This module has no persistence, auth, payment, stock or Firebase dependencies.
 * Do not use client-provided profit/eligibility inputs in production. */
export const LEVELS = ['Bronze', 'Prata', 'Ouro', 'Platina', 'Diamante', 'Mestre'] as const;
export type LoyaltyLevel = typeof LEVELS[number];
export type LoyaltySettings = {
  silver: number; gold: number; platinum: number; diamond: number; master: number;
  personalRate: number; referralRate: number; minMarginRate: number; holdDays: number;
  referralMinimum: number; welcomePoints: number; ambassadorEnabled: boolean;
};
export const DEFAULT_LOYALTY_SETTINGS: LoyaltySettings = {
  silver: 25000, gold: 60000, platinum: 30000, diamond: 60000, master: 100000,
  personalRate: 100, referralRate: 100, minMarginRate: 500, holdDays: 14,
  referralMinimum: 5000, welcomePoints: 100, ambassadorEnabled: true,
};
export const LEVEL_BENEFITS: Record<LoyaltyLevel, string[]> = {
  Bronze: ['1× AllPoints', 'Recompensas e vouchers'],
  Prata: ['1,25× AllPoints', 'Ofertas exclusivas'],
  Ouro: ['1,5× AllPoints', 'Acesso antecipado a promoções', 'Atendimento prioritário'],
  Platina: ['1,5× AllPoints', 'Campanhas e recompensas exclusivas'],
  Diamante: ['1,5× AllPoints', 'Prioridade nas pré-reservas', 'Ofertas selecionadas'],
  Mestre: ['1,5× AllPoints', 'AllCoins nas compras elegíveis', 'Programa de embaixadores opcional'],
};
export const REWARDS = [
  { id: 'five', title: 'Voucher 5%', cost: 200, percent: 5, max: 500 },
  { id: 'seven', title: 'Voucher 7%', cost: 500, percent: 7, max: 1500 },
  { id: 'ten', title: 'Voucher 10%', cost: 1000, percent: 10, max: 3000 },
  { id: 'shipping', title: 'Desconto de portes', cost: 400, percent: 0, max: 499 },
] as const;
export type RewardId = typeof REWARDS[number]['id'];
export type DemoCustomer = {
  id: string; name: string; code: string; oldTier: 'Bronze' | 'Prata' | 'Ouro';
  initialSpend: number; initialProfit: number; initialPoints: number; initialCoins: number;
  ambassador: boolean; invitedBy?: string;
};
export type DemoVoucher = { id: string; customerId: string; rewardId: RewardId; usedBy?: string };
export const DEMO_CATEGORIES = ['Filamentos', 'TV Box', 'Acessórios', 'Outros'] as const;
export type DemoCategory = typeof DEMO_CATEGORIES[number];
export type Campaign = {
  id: string; title: string; minLevel: LoyaltyLevel; exactLevel: boolean;
  category: DemoCategory | 'Todos'; excludeFilaments?: boolean; percent: number; cap: number; minimum: number;
  startDay: number; endDay: number; earlyDays: number; pointsCost: number;
  maxUses: number; enabled: boolean;
};
export type SupportRequest = {
  id: string; customerId: string; subject: string; message: string; level: LoyaltyLevel;
  priority: boolean; day: number; status: 'open' | 'resolved'; reply?: string;
};
export type PreorderOffer = { id: string; title: string; capacity: number; enabled: boolean };
export type PreorderRequest = {
  id: string; offerId: string; customerId: string; level: LoyaltyLevel; priority: boolean;
  day: number; status: 'waiting' | 'allocated' | 'cancelled';
};
export type DemoOrder = {
  id: string; customerId: string; referrerId?: string; title: string;
  subtotal: number; productCost: number; shippingPaid: number; shippingCost: number;
  category?: DemoCategory; campaignId?: string; campaignTitle?: string; campaignDiscount?: number; campaignPoints?: number;
  voucherId?: string; voucherDiscount: number; shippingDiscount: number; coinsUsed: number;
  paidMerchandise: number; paidTotal: number; contribution: number;
  earnPersonal: number; earnReferral: number; earnPoints: number;
  // Snapshot of the direct referral and qualifying rules when the order was created.
  referralMode?: 'pending' | 'qualifying' | 'active';
  referralQualificationMinimum?: number; qualificationBonus?: number;
  welcomePoints: number; // projected bonus only; settlement awards it once per invited customer
  eligible: boolean; ineligibleReason?: string; holdDays: number;
  status: 'pending' | 'delivered' | 'confirmed' | 'cancelled' | 'returned';
  createdDay: number; deliveredDay?: number; confirmedDay?: number; refunded: number;
  // Refunded is the cumulative gross merchandise fraction, 0..10000 basis points.
};
export const DEMO_NOTIFICATION_KINDS=['order','stock','campaign','news','level','coins','referral','preorder','support'] as const;
export type DemoNotificationKind=typeof DEMO_NOTIFICATION_KINDS[number];
export type DemoNotification = {
  id:string; customerId:string; day:number; kind:DemoNotificationKind;
  title:string; message:string; read:boolean;
};
export type LoyaltyDemo = {
  achievementYear?:number; annualAchievements?:Record<string,import('./annualAchievements').AnnualAchievement[]>; achievementVisibility?:Record<string,boolean>;
  version: 2; day: number; settings: LoyaltySettings; customers: DemoCustomer[];
  orders: DemoOrder[]; vouchers: DemoVoucher[]; nextId: number;
  notifications?: DemoNotification[]; notificationPreferences?:Record<string,Partial<Record<DemoNotificationKind,boolean>>>; campaigns?: Campaign[]; supportRequests?: SupportRequest[]; preorderOffers?: PreorderOffer[]; preorderRequests?: PreorderRequest[];
};
export type BasketInput = {
  customerId: string; title: string; subtotal: number; productCost: number;
  shippingPaid: number; shippingCost: number; coinsUsed: number; voucherId?: string;
  referrerCode?: string; excluded: boolean; category?: DemoCategory; campaignId?: string;
};
export const initialLoyaltyDemo = (): LoyaltyDemo => ({
  version: 2, day: 0, settings: { ...DEFAULT_LOYALTY_SETTINGS }, nextId: 1, orders: [], vouchers: [], notifications: [],
  campaigns: [
    {id:'C-PRATA',title:'5% nos filamentos',minLevel:'Prata',exactLevel:false,category:'Filamentos',percent:5,cap:500,minimum:2500,startDay:0,endDay:30,earlyDays:0,pointsCost:0,maxUses:1,enabled:true},
    {id:'C-ANTECIPADO',title:'Campanha de acessórios',minLevel:'Bronze',exactLevel:false,category:'Acessórios',percent:8,cap:400,minimum:1500,startDay:3,endDay:12,earlyDays:3,pointsCost:0,maxUses:1,enabled:true},
    {id:'C-PLATINA',title:'Recompensa Platina: 10% nos filamentos',minLevel:'Platina',exactLevel:false,category:'Filamentos',percent:10,cap:800,minimum:3000,startDay:0,endDay:30,earlyDays:0,pointsCost:300,maxUses:1,enabled:true},
    {id:'C-DIAMANTE',title:'Oferta Diamante: 5% em TV Box',minLevel:'Diamante',exactLevel:false,category:'TV Box',percent:5,cap:500,minimum:2500,startDay:0,endDay:30,earlyDays:0,pointsCost:0,maxUses:1,enabled:true},
  ],
  supportRequests: [], preorderOffers: [{id:'P-DEMO',title:'Novo lote de filamentos (teste)',capacity:2,enabled:true}], preorderRequests: [],
  customers: [
    { id: 'bruno', name: 'Bruno Silva', code: 'BRUNO01', oldTier: 'Bronze', initialSpend: 8500, initialProfit: 1600, initialPoints: 85, initialCoins: 0, ambassador: false },
    { id: 'ines', name: 'Inês Rocha', code: 'INES01', oldTier: 'Prata', initialSpend: 38000, initialProfit: 7400, initialPoints: 360, initialCoins: 0, ambassador: false },
    { id: 'miguel', name: 'Miguel Santos', code: 'MIGUEL01', oldTier: 'Ouro', initialSpend: 128000, initialProfit: 28000, initialPoints: 980, initialCoins: 0, ambassador: false },
    { id: 'sofia', name: 'Sofia Costa', code: 'SOFIA01', oldTier: 'Ouro', initialSpend: 245000, initialProfit: 48000, initialPoints: 1450, initialCoins: 0, ambassador: false },
    { id: 'diogo', name: 'Diogo Martins', code: 'DIOGO01', oldTier: 'Ouro', initialSpend: 426000, initialProfit: 97000, initialPoints: 1880, initialCoins: 0, ambassador: false },
    { id: 'ana', name: 'Ana Ferreira', code: 'ANA01', oldTier: 'Ouro', initialSpend: 520000, initialProfit: 115000, initialPoints: 1250, initialCoins: 1250, ambassador: true },
    { id: 'novo', name: 'Cliente novo', code: 'NOVO01', oldTier: 'Bronze', initialSpend: 0, initialProfit: 0, initialPoints: 0, initialCoins: 0, ambassador: false },
    { id: 'novo2', name: 'Cliente novo 2', code: 'NOVO02', oldTier: 'Bronze', initialSpend: 0, initialProfit: 0, initialPoints: 0, initialCoins: 0, ambassador: false },
  ],
});
const safeInteger = (v: number, max = 100000000) => Number.isSafeInteger(v) && v >= 0 && v <= max;
const roundedPart = (v: number, part: number) => Math.round(v * part / 10000);
const retained = (v: number, refund: number) => v - roundedPart(v, refund);
const fail = (why: string): never => { throw new Error(why); };
export function validateLoyaltySettings(s: LoyaltySettings): void {
  if (![s.silver,s.gold,s.platinum,s.diamond,s.master].every(v => safeInteger(v) && v > 0) || s.silver >= s.gold || s.platinum >= s.diamond || s.diamond >= s.master) fail('Os limites de cada grupo têm de ser positivos e crescentes.');
  if (![s.personalRate,s.referralRate,s.minMarginRate].every(v => safeInteger(v, 10000)) || s.personalRate + s.referralRate > 10000) fail('As percentagens devem estar entre 0 e 100%.');
  if (!safeInteger(s.holdDays, 90) || s.holdDays < 1 || !safeInteger(s.referralMinimum) || s.referralMinimum < 1 || !safeInteger(s.welcomePoints, 10000)) fail('Indique um prazo entre 1 e 90 dias, mínimo de compra positivo e bónus de pontos válido.');
}
export function levelFor(spend: number, profit: number, oldTier: DemoCustomer['oldTier'], settings: LoyaltySettings): LoyaltyLevel {
  if (spend >= settings.gold || oldTier === 'Ouro') {
    if (profit >= settings.master) return 'Mestre';
    if (profit >= settings.diamond) return 'Diamante';
    if (profit >= settings.platinum) return 'Platina';
    return 'Ouro';
  }
  if (spend >= settings.silver || oldTier === 'Prata') return 'Prata';
  return 'Bronze';
}
export const multiplierFor = (level: LoyaltyLevel) => level === 'Bronze' ? 1 : level === 'Prata' ? 1.25 : 1.5;
export function orderEconomics(order: DemoOrder) {
  if (order.status === 'cancelled') return { paid: 0, profit: 0, cost: 0, personal: 0, referral: 0, points: 0, used: 0 };
  const refund = order.refunded;
  const paid = retained(order.paidMerchandise, refund) + (refund === 10000 ? 0 : order.shippingPaid - order.shippingDiscount);
  const cost = retained(order.productCost, refund) + order.shippingCost;
  const profit = paid - cost;
  const personal = Math.min(retained(order.earnPersonal, refund), Math.max(0,profit));
  // A qualifying order loses its initial referral commission if a return puts it below the minimum.
  const meetsMinimum = order.referralMode !== 'qualifying' || retained(order.paidMerchandise, refund) >= (order.referralQualificationMinimum ?? Infinity);
  const referral = meetsMinimum ? Math.min(retained(order.earnReferral, refund), Math.max(0,profit-personal)) : 0;
  return {
    paid, profit, cost,
    personal, referral,
    points: Math.floor(order.earnPoints * (10000-refund)/10000), used: retained(order.coinsUsed, refund),
  };
}
const confirmed = (o: DemoOrder) => o.status === 'confirmed' || o.status === 'returned';
/** A referral stays attached to the invited account for life. Its activation
 * requires a confirmed eligible order with at least the snapshotted minimum
 * in retained, actually paid merchandise. Refunds can suspend activation.
 * All qualifying orders are candidates; the first valid confirmation owns the
 * single welcome bonus. Previously confirmed follow-up sales retain their
 * snapshotted direct commission, subject to their own refunds. */
function qualificationOrderFor(demo: LoyaltyDemo, customer: DemoCustomer): DemoOrder | undefined {
  if (!customer.invitedBy) return undefined;
  return demo.orders.filter(o => o.customerId===customer.id && o.referrerId===customer.invitedBy && confirmed(o) && o.eligible &&
    o.referralQualificationMinimum !== undefined && retained(o.paidMerchandise,o.refunded)>=o.referralQualificationMinimum && orderEconomics(o).profit>0)
    .sort((a,b)=>(a.confirmedDay??Infinity)-(b.confirmedDay??Infinity) || a.id.localeCompare(b.id))[0];
}
export function referralState(demo:LoyaltyDemo,id:string) {
  const customer=demo.customers.find(c=>c.id===id) ?? fail('Cliente não encontrado.');
  const referrer=demo.customers.find(c=>c.id===customer.invitedBy);
  const qualification=qualificationOrderFor(demo,customer);
  return {status: (!referrer?'none':qualification?'active':'pending') as 'none'|'pending'|'active', referrer, qualification, welcomePoints: qualification?.qualificationBonus??0};
}

export function accountFor(demo: LoyaltyDemo, id: string) {
  const c = demo.customers.find(c => c.id === id) ?? fail('Cliente não encontrado.');
  let spend = c.initialSpend, profit = c.initialProfit, points = c.initialPoints, coins = c.initialCoins,
    pendingCoins = 0, earnedPersonal = 0, earnedReferral = 0, spentCoins = 0, cost = c.initialSpend-c.initialProfit;
  const referral = referralState(demo,id);
  const referredClients=demo.customers.filter(c=>c.invitedBy===id);
  const referredCount=referredClients.filter(c=>referralState(demo,c.id).status==='active').length;
  const pendingReferrals=referredClients.length-referredCount;
  let referralSales = 0;
  for (const o of demo.orders) {
    const e = orderEconomics(o);
    if (o.customerId === id) {
      coins -= e.used; spentCoins += e.used;
      if (o.status !== 'cancelled' && o.refunded < 10000) points -= o.campaignPoints ?? 0;
      if (confirmed(o)) {
        spend += e.paid; profit += e.profit; cost += e.cost;
        coins += e.personal; earnedPersonal += e.personal; points += e.points;

      } else if (o.status !== 'cancelled') pendingCoins += e.personal;
    }
    if (o.referrerId === id && o.status !== 'cancelled') {
      if (confirmed(o)) {
        coins += e.referral; earnedReferral += e.referral;
        if (o.refunded < 10000) {
          if (o.eligible && (o.referralMode==='active' || (o.referralMode==='qualifying' && e.referral>0))) referralSales += retained(o.paidMerchandise,o.refunded);
        }
      } else pendingCoins += e.referral;
    }
  }
  points += referral.welcomePoints;
  for (const v of demo.vouchers) if (v.customerId === id) points -= REWARDS.find(r => r.id === v.rewardId)!.cost;
  const level = levelFor(spend, profit, c.oldTier, demo.settings);
  const nextLevel = LEVELS[LEVELS.indexOf(level)+1];
  const progress = (() => {
    if (!nextLevel) return 100;
    const s = demo.settings;
    const [value, lower, upper] = nextLevel === 'Prata' ? [spend,0,s.silver] : nextLevel === 'Ouro' ? [spend,s.silver,s.gold] : nextLevel === 'Platina' ? [profit,0,s.platinum] : nextLevel === 'Diamante' ? [profit,s.platinum,s.diamond] : [profit,s.diamond,s.master];
    // Coarse progress avoids displaying the underlying product costs or exact profit.
    return Math.max(0, Math.min(95, Math.floor(100*(value-lower)/(upper-lower)/5)*5));
  })();
  return { customer:c, spend, profit, cost, points, coins, availableCoins: Math.max(0,coins), pendingCoins, level, nextLevel, progress, earnedPersonal, earnedReferral, spentCoins, referralSales, referredCount, pendingReferrals, referral, canBeInvited: !c.invitedBy && c.initialSpend===0 && !demo.orders.some(o=>o.customerId===id && o.status!=='cancelled'), netAfterRewards: profit-earnedPersonal-earnedReferral };
}
export function quoteBasket(demo: LoyaltyDemo, input: BasketInput): Omit<DemoOrder,'id'|'status'|'createdDay'|'refunded'> {
  const { customerId, subtotal, productCost, shippingPaid, shippingCost, coinsUsed } = input;
  if (![subtotal, productCost, shippingPaid, shippingCost, coinsUsed].every(v => safeInteger(v)) || subtotal <= 0) fail('Indique valores válidos e um subtotal superior a zero.');
  if (!input.title.trim()) fail('Indique o produto ou encomenda.');
  const a = accountFor(demo, customerId);
  if (coinsUsed > a.availableCoins || coinsUsed > subtotal) fail('AllCoins insuficientes ou superiores ao valor dos produtos.');
  let voucherDiscount = 0, shippingDiscount = 0;
  if (input.voucherId) {
    if (coinsUsed > 0) fail('Nesta proposta, um voucher AllPoints não acumula com AllCoins.');
    const voucher = demo.vouchers.find(v => v.id === input.voucherId && v.customerId === customerId && !v.usedBy) ?? fail('Voucher indisponível.');
    const reward = REWARDS.find(r => r.id === voucher.rewardId)!;
    if (reward.percent) voucherDiscount = Math.min(reward.max, Math.round(subtotal * reward.percent/100));
    else shippingDiscount = Math.min(shippingPaid,reward.max);
  }
  let campaign: Campaign | undefined, campaignDiscount = 0;
  if (input.campaignId) {
    if (input.voucherId || coinsUsed > 0) fail('Uma campanha não acumula com vouchers nem AllCoins.');
    campaign = (demo.campaigns ?? []).find(c => c.id === input.campaignId) ?? fail('Campanha inexistente.');
    const reason = campaignBlockReason(demo, customerId, campaign, subtotal, input.category);
    if (reason) fail(reason);
    campaignDiscount = Math.min(campaign.cap, Math.round(subtotal * campaign.percent / 100));
    if (campaignDiscount <= 0) fail('O desconto desta campanha é nulo.');
  }
  const paidMerchandise = subtotal - voucherDiscount - coinsUsed - campaignDiscount;
  const paidTotal = paidMerchandise + shippingPaid - shippingDiscount;
  const contribution = paidTotal - productCost - shippingCost;
  const margin = paidMerchandise > 0 ? contribution * 10000 / paidMerchandise : -1;
  const s = demo.settings;
  const eligible = !input.excluded && paidMerchandise > 0 && contribution > 0 && margin >= s.minMarginRate;
  let referrer = a.referral.referrer;
  const code = input.referrerCode?.trim().toUpperCase();
  if (code) {
    const requested = demo.customers.find(c => c.code === code) ?? fail('Código de recomendação inexistente.');
    if (requested.id === customerId) fail('Não pode usar o seu próprio código.');
    if (referrer && requested.id !== referrer.id) fail('Esta conta já está ligada a outro embaixador.');
    if (!referrer) {
      if (!a.canBeInvited) fail('O convite destina-se a clientes novos, antes da primeira compra.');
      if (!s.ambassadorEnabled || !requested.ambassador || accountFor(demo,requested.id).level!=='Mestre') fail('Este código não pertence a um embaixador ativo.');
      referrer=requested;
    }
  }
  const referrerEligible = Boolean(s.ambassadorEnabled && referrer?.ambassador && accountFor(demo,referrer.id).level==='Mestre');
  const qualifies = Boolean(referrer && referrerEligible && eligible && paidMerchandise>=s.referralMinimum);
  const referralMode = referrer ? a.referral.status==='active' ? 'active' as const : qualifies ? 'qualifying' as const : 'pending' as const : undefined;
  let earnPersonal = eligible && a.level === 'Mestre' ? roundedPart(paidMerchandise,s.personalRate) : 0;
  let earnReferral = eligible && referrerEligible && (referralMode==='active'||referralMode==='qualifying') ? roundedPart(paidMerchandise,s.referralRate) : 0;
  // Don't create an order that gives away more in rewards than its profit.
  const rewardLimit = Math.max(0, contribution);
  earnPersonal = Math.min(earnPersonal,rewardLimit);
  earnReferral = Math.min(earnReferral,rewardLimit-earnPersonal);
  return { customerId, title:input.title.trim().slice(0,100), referrerId:referrer?.id,
    subtotal, productCost, shippingPaid, shippingCost, voucherId:input.voucherId || undefined,
    category:input.category, campaignId:campaign?.id, campaignTitle:campaign?.title, campaignDiscount, campaignPoints:campaign?.pointsCost ?? 0,
    voucherDiscount, shippingDiscount, coinsUsed, paidMerchandise, paidTotal, contribution,
    earnPersonal, earnReferral, earnPoints:Math.floor(paidMerchandise * multiplierFor(a.level)/100),
    referralMode, referralQualificationMinimum: qualifies ? s.referralMinimum : undefined,
    qualificationBonus: qualifies ? s.welcomePoints : undefined, welcomePoints: referralMode==='qualifying' ? s.welcomePoints : 0,
    eligible, ineligibleReason: eligible ? undefined : input.excluded ? 'Produto excluído da campanha' : 'Margem elegível insuficiente', holdDays:s.holdDays,
  };
}
export function createDemoOrder(demo: LoyaltyDemo, input: BasketInput): LoyaltyDemo {
  const quote = quoteBasket(demo,input);
  const id = `T-${String(demo.nextId).padStart(4,'0')}`;
  return { ...demo, nextId:demo.nextId+1,
    customers:quote.referrerId?demo.customers.map(c=>c.id===input.customerId&&!c.invitedBy?{...c,invitedBy:quote.referrerId}:c):demo.customers,
    orders:[{...quote,id,status:'pending',createdDay:demo.day,refunded:0},...demo.orders],
    vouchers:demo.vouchers.map(v=>v.id===quote.voucherId?{...v,usedBy:id}:v) };
}
export function deliverDemoOrder(demo: LoyaltyDemo, id: string): LoyaltyDemo {
  const order = demo.orders.find(o=>o.id===id);
  if (!order || order.status!=='pending') fail('Só pode entregar uma encomenda pendente.');
  return {...demo, orders:demo.orders.map(o=>o.id===id?{...o,status:'delivered',deliveredDay:demo.day}:o)};
}
export function advanceDemoDays(demo: LoyaltyDemo, days: number): LoyaltyDemo {
  if (!safeInteger(days,365) || days < 1) fail('Prazo de simulação inválido.');
  const day = demo.day+days;
  return {...demo,day,orders:demo.orders.map(o=>o.status==='delivered' && day-(o.deliveredDay??day)>=o.holdDays ? {...o,status:'confirmed',confirmedDay:day} : o)};
}
export function cancelDemoOrder(demo: LoyaltyDemo, id: string): LoyaltyDemo {
  const order = demo.orders.find(o=>o.id===id);
  if (!order || order.status!=='pending') fail('Só é possível cancelar uma encomenda ainda não entregue.');
  return {...demo,orders:demo.orders.map(o=>o.id===id?{...o,status:'cancelled'}:o),vouchers:demo.vouchers.map(v=>v.usedBy===id?{...v,usedBy:undefined}:v)};
}
export function returnDemoOrder(demo: LoyaltyDemo, id: string, fraction: number): LoyaltyDemo {
  const order = demo.orders.find(o=>o.id===id) ?? fail('Encomenda inexistente.');
  if (!['delivered','confirmed','returned'].includes(order.status) || !safeInteger(fraction,10000) || fraction <= order.refunded) fail('Indique uma percentagem cumulativa de devolução superior à atual.');
  const full = fraction === 10000;
  // A full return before settlement is recorded as a return, with zero earnings
  // and a real simulated outbound shipping cost. A partial return remains on hold.
  const status = full || confirmed(order) ? 'returned' : order.status;
  return {...demo,orders:demo.orders.map(o=>o.id===id?{...o,refunded:fraction,status}:o),vouchers:full?demo.vouchers.map(v=>v.usedBy===id?{...v,usedBy:undefined}:v):demo.vouchers};
}
export function redeemDemoPoints(demo: LoyaltyDemo, customerId: string, rewardId: RewardId): LoyaltyDemo {
  const reward = REWARDS.find(r=>r.id===rewardId) ?? fail('Recompensa inexistente.');
  if (accountFor(demo,customerId).points < reward.cost) fail('AllPoints insuficientes.');
  return {...demo,nextId:demo.nextId+1,vouchers:[{id:`V-${String(demo.nextId).padStart(4,'0')}`,customerId,rewardId},...demo.vouchers]};
}
export function setAmbassador(demo: LoyaltyDemo, id: string, enabled: boolean): LoyaltyDemo {
  if (enabled && (!demo.settings.ambassadorEnabled || accountFor(demo,id).level !== 'Mestre')) fail('Programa de embaixadores reservado a membros Mestre.');
  return {...demo,customers:demo.customers.map(c=>c.id===id?{...c,ambassador:enabled}:c)};
}

/** Benefits are implemented by eligibility checks, not just displayed badges.
 * Preview IDs and the simulated cart category must be replaced with trusted
 * customer/product data when these rules are connected to the live backend. */
const atLeast = (level: LoyaltyLevel, minimum: LoyaltyLevel) => LEVELS.indexOf(level) >= LEVELS.indexOf(minimum);
export const campaignAudienceMatches = (level:LoyaltyLevel,c:Campaign) =>
  c.exactLevel ? level === c.minLevel : atLeast(level,c.minLevel);
export const campaignOpens = (level:LoyaltyLevel,c:Campaign) =>
  c.startDay - (atLeast(level,'Ouro') ? c.earlyDays : 0);
export const campaignUses = (demo:LoyaltyDemo,customerId:string,campaignId:string) =>
  demo.orders.filter(o=>o.campaignId===campaignId && o.customerId===customerId && o.status!=='cancelled' && o.refunded<10000).length;
export function campaignBlockReason(demo:LoyaltyDemo,customerId:string,c:Campaign,subtotal?:number,category?:DemoCategory):string|undefined {
  const a=accountFor(demo,customerId);
  if (!c.enabled || demo.day > c.endDay) return 'Campanha indisponível ou terminada.';
  if (!campaignAudienceMatches(a.level,c)) return 'Campanha não disponível para este escalão.';
  if (demo.day < campaignOpens(a.level,c)) return 'A campanha ainda não abriu para este escalão.';
  if (campaignUses(demo,customerId,c.id)>=c.maxUses) return 'Limite de utilizações desta campanha atingido.';
  if (a.points<c.pointsCost) return 'AllPoints insuficientes para esta recompensa.';
  if (subtotal!==undefined && subtotal<c.minimum) return 'Subtotal inferior ao mínimo da campanha.';
  if (subtotal!==undefined && c.category==='Todos' && c.excludeFilaments && (!category || category==='Filamentos')) return 'Esta campanha exclui filamentos.';
  if (subtotal!==undefined && c.category!=='Todos' && c.category!==category) return 'Esta campanha não se aplica à categoria selecionada.';
}
export function saveCampaign(demo:LoyaltyDemo,draft:Omit<Campaign,'id'>,id?:string):LoyaltyDemo {
  if (!draft.title.trim() || draft.title.length>100) fail('Indique um nome de campanha válido.');
  if (!LEVELS.includes(draft.minLevel) || !['Todos',...DEMO_CATEGORIES].includes(draft.category)) fail('Escalão ou categoria inválidos.');
  if (![draft.cap,draft.minimum,draft.startDay,draft.endDay,draft.pointsCost].every(v=>safeInteger(v)) ||
    !safeInteger(draft.percent,100) || draft.percent<1 || draft.cap<1 || draft.endDay<draft.startDay ||
    !safeInteger(draft.earlyDays,30) || !safeInteger(draft.maxUses,100) || draft.maxUses<1) fail('Verifique os valores, limites e prazo da campanha.');
  if (draft.pointsCost>0 && !atLeast(draft.minLevel,'Platina')) fail('Recompensas exclusivas em pontos começam no nível Platina.');
  const current=demo.campaigns??[];
  if (id && !current.some(c=>c.id===id)) fail('Campanha inexistente.');
  const campaign={...draft,title:draft.title.trim(),id:id??'C-'+demo.nextId};
  return {...demo,nextId:demo.nextId+(id?0:1),campaigns:id?current.map(c=>c.id===id?campaign:c):[campaign,...current]};
}
export function addSupportRequest(demo:LoyaltyDemo,customerId:string,subject:string,message:string):LoyaltyDemo {
  if (!subject.trim()||subject.length>100||!message.trim()||message.length>2000) fail('Preencha o assunto e a mensagem.');
  const {level}=accountFor(demo,customerId);
  const request:SupportRequest={id:'S-'+demo.nextId,customerId,subject:subject.trim(),message:message.trim(),level,priority:atLeast(level,'Ouro'),day:demo.day,status:'open'};
  return {...demo,nextId:demo.nextId+1,supportRequests:[...(demo.supportRequests??[]),request]};
}
export function supportQueue(demo:LoyaltyDemo) {
  return (demo.supportRequests??[]).filter(r=>r.status==='open').sort((a,b)=>Number(b.priority)-Number(a.priority)||a.day-b.day);
}
export function resolveSupportRequest(demo:LoyaltyDemo,id:string,reply:string):LoyaltyDemo {
  if (!reply.trim()||reply.length>2000) fail('Escreva uma resposta.');
  if (!(demo.supportRequests??[]).some(r=>r.id===id&&r.status==='open')) fail('Pedido não disponível.');
  return {...demo,supportRequests:demo.supportRequests!.map(r=>r.id===id?{...r,status:'resolved',reply:reply.trim()}:r)};
}
export function savePreorderOffer(demo:LoyaltyDemo,title:string,capacity:number,enabled:boolean,id?:string):LoyaltyDemo {
  if (!title.trim()||title.length>100||!safeInteger(capacity,10000)||capacity<1) fail('Indique um produto e uma quantidade válida.');
  if (id && !(demo.preorderOffers??[]).some(o=>o.id===id)) fail('Pré-reserva inexistente.');
  if(id && capacity<(demo.preorderRequests??[]).filter(r=>r.offerId===id&&r.status==='allocated').length) fail('A quantidade não pode ficar abaixo das unidades já atribuídas.');
  const offer={id:id??'P-'+demo.nextId,title:title.trim(),capacity,enabled};
  const offers=demo.preorderOffers??[];
  return {...demo,nextId:demo.nextId+(id?0:1),preorderOffers:id?offers.map(o=>o.id===id?offer:o):[offer,...offers]};
}
export function preorderQueue(demo:LoyaltyDemo,offerId:string) {
  return (demo.preorderRequests??[]).filter(r=>r.offerId===offerId&&r.status==='waiting').sort((a,b)=>Number(b.priority)-Number(a.priority)||a.day-b.day);
}
export function preorderRemaining(demo:LoyaltyDemo,offer:PreorderOffer) {
  return Math.max(0,offer.capacity-(demo.preorderRequests??[]).filter(r=>r.offerId===offer.id&&r.status==='allocated').length);
}
export function requestPreorder(demo:LoyaltyDemo,customerId:string,offerId:string):LoyaltyDemo {
  const offer=(demo.preorderOffers??[]).find(o=>o.id===offerId);
  if (!offer?.enabled) fail('Pré-reserva indisponível.');
  if ((demo.preorderRequests??[]).some(r=>r.offerId===offerId&&r.customerId===customerId&&r.status!=='cancelled')) fail('Já existe uma pré-reserva deste produto.');
  const {level}=accountFor(demo,customerId);
  const request:PreorderRequest={id:'P-R-'+demo.nextId,offerId,customerId,level,priority:atLeast(level,'Diamante'),day:demo.day,status:'waiting'};
  return {...demo,nextId:demo.nextId+1,preorderRequests:[...(demo.preorderRequests??[]),request]};
}
export function allocateNextPreorder(demo:LoyaltyDemo,offerId:string):LoyaltyDemo {
  const offer=(demo.preorderOffers??[]).find(o=>o.id===offerId) ?? fail('Pré-reserva inexistente.');
  if (preorderRemaining(demo,offer)<1) fail('Não existem unidades disponíveis.');
  const next=preorderQueue(demo,offerId)[0] ?? fail('Não existem clientes em espera.');
  return {...demo,preorderRequests:demo.preorderRequests!.map(r=>r.id===next.id?{...r,status:'allocated'}:r)};
}
export function cancelPreorder(demo:LoyaltyDemo,id:string,customerId?:string):LoyaltyDemo {
  if (!(demo.preorderRequests??[]).some(r=>r.id===id&&r.status!=='cancelled'&&(!customerId||r.customerId===customerId))) fail('Pré-reserva indisponível.');
  return {...demo,preorderRequests:demo.preorderRequests!.map(r=>r.id===id?{...r,status:'cancelled'}:r)};
}
