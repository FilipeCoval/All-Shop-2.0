import { couponAvailable, couponSharingEnabled } from '../src/domain/couponPolicy';
import { hasBirthday } from '../src/domain/customerBirthday';
import React, { useEffect, useState } from 'react';
import { ArrowRight, Award, Calendar, Check, CircleHelp, Coins, Copy, Crown, Gem, Gift, History, Loader2, Lock, Medal, Share2, ShieldCheck, Star, Ticket, Trophy, UsersRound } from 'lucide-react';
import type { User, Coupon } from '../types';
import { modularDb } from '../services/firebaseConfig';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { AchievementCollection, useAchievementProfile } from '../src/features/achievements/LiveAchievementCollection';
import { AchievementBadges } from '../src/features/achievements/AchievementBadge';
import type { AnnualAchievement } from '../src/domain/annualAchievements';
import { redeemLoyaltyReward, loadMyLoyaltyProgress, loyaltyProfileRequest } from '../services/api';
import { LOYALTY_TIERS, SHARE_URL } from '../constants';
import { displayedTier, journeyProgress, progressBetween } from '../src/domain/loyaltyJourney';
import { ACHIEVEMENT_LEVELS, type AchievementLevel } from '../src/domain/annualAchievements';
import './loyaltyPublic.css';

// The approved preview's presentation, using only existing account data.
// No demo profiles, fictional movements, redeemable AllCoins or false entitlements.
const tierIcons = { Bronze: Medal, Prata: Medal, Ouro: Trophy, Platina: Award, Diamante: Gem, Mestre: Crown };
const tierColors = { Bronze: '#ad6a39', Prata: '#6b7b91', Ouro: '#b48618', Platina: '#527c94', Diamante: '#087db4', Mestre: '#8651be' };
const money = (n: number) => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(n);
const integer = (n: number) => new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 0 }).format(n);
const multiplier = (level: AchievementLevel) => level === 'Bronze' ? '1' : level === 'Prata' ? '1,25' : '1,5';
type Wallet={active:boolean;tier:AchievementLevel|null;balanceCents:number;ambassadorActive:boolean;code:string|null;associated:boolean;pendingInvite:boolean;referredCustomers:number;pendingReferrals:number;referredPaidCents:number;referredCoinsCents:number;movements:{id:string;kind:string;cents:number;date:string;orderId?:string}[]};
const coins=(cents:number)=>new Intl.NumberFormat('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2}).format(cents/100);
const tierStyle = (level: AchievementLevel) => ({ '--tier-color': tierColors[level] } as React.CSSProperties);
const REWARDS = [
  { id: 'voucher_5', points: 200, label: 'Voucher 5%', desc: 'Desconto máx. 5 €' },
  { id: 'voucher_7', points: 500, label: 'Voucher 7%', desc: 'Desconto máx. 15 €' },
  { id: 'voucher_10', points: 1000, label: 'Voucher 10%', desc: 'Desconto máx. 30 €' },
  { id: 'free_shipping', points: 400, label: 'Portes Grátis', desc: 'Portugal continental até 2 kg · máximo 4,99 €' },
];
const tierDetails = [
  { requirement: 'Desde o registo', detail: 'Começa a acumular pontos nas compras elegíveis.', benefits: ['Recompensas e vouchers'] },
  { requirement: '250,00 € em compras acumuladas', detail: 'Mais 25% de pontos do que no Bronze.', benefits: ['Ofertas exclusivas'] },
  { requirement: '600,00 € em compras acumuladas', detail: 'Mais 50% de pontos do que no Bronze.', benefits: ['Acesso antecipado a promoções', 'Atendimento prioritário'] },
  { requirement: 'Atinge Ouro e completa o objetivo Platina', detail: 'Mantém o máximo de pontos e desbloqueia novas campanhas.', benefits: ['Campanhas e recompensas exclusivas'] },
  { requirement: 'Atinge Platina e completa o objetivo Diamante', detail: 'As compras elegíveis aproximam-te de Mestre.', benefits: ['Prioridade nas pré-reservas', 'Ofertas selecionadas'] },
  { requirement: 'Atinge Diamante e completa o objetivo Mestre', detail: 'Recompensas nas próprias compras e convites diretos.', benefits: ['1% em AllCoins nas próprias compras elegíveis', '1% da contribuição das compras elegíveis dos convidados associados', 'Adesão de afiliado opcional'] },
];
function Heading({ title, detail }: { title: string; detail?: string }) {
  return <div className="lp-section-title"><div><h2>{title}</h2>{detail && <p>{detail}</p>}</div></div>;
}
type VerifiedProgress = { projectedTier: AchievementLevel; nextTier: AchievementLevel | null; progress: number; confirmedOrders: number };
function TierCards({ user, level, verified, medals, launched }: { user: User | null; level:AchievementLevel; verified?: VerifiedProgress; medals: AnnualAchievement[]; launched:boolean }) {
  const index = user ? ACHIEVEMENT_LEVELS.indexOf(level) : -1;
  const spend = Math.max(0, user?.totalSpent || 0);
  return <section className="lp-levels">
    <Heading title="O teu percurso" detail="Os benefícios dos escalões anteriores mantêm-se, sujeitos às suas condições e disponibilidade. Consulta os requisitos e o teu progresso."/>
    <div className="lp-level-grid">{ACHIEVEMENT_LEVELS.map((tier, i) => {
      const Icon = tierIcons[tier], active = index === i, achieved = index > i, next = index === i - 1;
      const threshold = i === 1 ? LOYALTY_TIERS.SILVER.threshold : LOYALTY_TIERS.GOLD.threshold;
      const projected = i >= 3 && verified && verified.confirmedOrders > 0;
      const progress = active || achieved ? 100 : next && i < 3 && user ? Math.floor(progressBetween(spend, i===2?LOYALTY_TIERS.SILVER.threshold:0,threshold)) : projected ? (ACHIEVEMENT_LEVELS.indexOf(verified.projectedTier) >= i ? 100 : verified.nextTier === tier ? verified.progress : 0) : 0;
      const info = tierDetails[i];
      return <article key={tier} className={`lp-level-card ${active ? 'current' : ''}`} style={tierStyle(tier)}>
        <div className="lp-level-top"><span className="lp-level-icon"><Icon size={23}/></span>{active ? <span className="lp-active-tag">Nível atual</span> : achieved ? <Check size={17} className="lp-achieved" aria-label="Conquistado"/> : i >= 3 ? <Lock size={15} className="lp-locked" aria-label="Por desbloquear"/> : null}</div>
        <h3>{tier}</h3><div className="lp-level-mult">{multiplier(tier)}× <small>AllPoints</small></div>
        <div className="lp-tier-requirement"><span>Como atingir</span><strong>{info.requirement}</strong><p>{info.detail}</p></div>
        {user && <div className="lp-tier-progress"><div><span>{active ? 'Nível atingido' : achieved ? 'Conquistado' : i >= 3 ? projected ? 'Progresso confirmado' : 'Programa 2027' : next ? 'Próximo nível' : 'Por desbloquear'}</span><strong>{progress}%</strong></div><div className="lp-tier-track" role="progressbar" aria-label={`Progresso ${tier}`} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><i style={{width: `${progress}%`}}/></div>{next && i < 3 && <small>Faltam {money(Math.max(0, threshold - spend))} em compras.</small>}{i >= 3 && !active && !achieved && <small>{projected ? 'Compras elegíveis confirmadas.' : launched?'Aguardam-se compras elegíveis confirmadas.':'Novas compras a partir de 01/01/2027.'}</small>}</div>}
        <ul>{info.benefits.map(benefit => <li key={benefit}><Check size={14}/>{benefit}</li>)}</ul>{medals.some(medal=>medal.level===tier)&&<div className="lp-level-medals"><AchievementBadges medals={medals.filter(medal=>medal.level===tier)}/></div>}
      </article>;
    })}</div>
    <p className="lp-disclosure"><CircleHelp size={15}/> Até Ouro, conta o valor acumulado em compras. Os níveis conquistados em 2026 mantêm-se. A progressão para Platina, Diamante e Mestre começa apenas com novas compras elegíveis de 2027; o valor gasto, por si só, não determina o escalão.</p>
  </section>;
}

interface AllPointsProps {
  user: User | null;
  onUpdateUser: (user: Partial<User>) => void;
  onOpenLogin: () => void;
  isEmbedded?: boolean;
}
export default function LoyaltyPage({ user, onUpdateUser, onOpenLogin, isEmbedded = false }: AllPointsProps) {
  const [loading, setLoading] = useState(false);
  const [generatedCoupon, setGeneratedCoupon] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [coupons, setCoupons] = useState<{ uid: string; items: Coupon[] } | null>(null);
  const [copied, setCopied] = useState('');
  const uid = user?.uid;
  const [program, setProgram] = useState<{active: boolean; started: boolean} | null>(null);
  useEffect(() => {
    let alive = true;
    loyaltyProfileRequest('program_status').then(data => { if (alive) setProgram(data.program); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const [walletRecord,setWalletRecord]=useState<{uid:string;wallet?:Wallet;error?:string}|null>(null);
  const wallet=walletRecord?.uid===uid?walletRecord?.wallet:undefined;
  const launched=program?.started ?? Date.now()>=Date.parse('2027-01-01T00:00:00Z');
  const programActive=wallet?.active ?? program?.active ?? false;
  useEffect(()=>{let alive=true;setWalletRecord(null);if(uid)loyaltyProfileRequest('my_wallet').then(data=>{if(alive)setWalletRecord({uid,wallet:data.wallet});}).catch(()=>{if(alive)setWalletRecord({uid,error:'Não foi possível carregar a carteira.'});});return()=>{alive=false;};},[uid]);
  async function toggleAmbassador(active:boolean){if(!uid||loading)return;setLoading(true);setError(null);try{const data=await loyaltyProfileRequest('set_ambassador',{active});setWalletRecord({uid,wallet:data.wallet});}catch(e){setError(e instanceof Error?e.message:'Não foi possível alterar a adesão.');}finally{setLoading(false);}}
  const inviteUrl=wallet?.code?`${SHARE_URL}/#/?ref=${wallet.code}`:'';
  async function shareAmbassador(){if(!inviteUrl)return;if(navigator.share){try{await navigator.share({title:'All-Shop',text:'Ganha 100 AllPoints na primeira compra elegível de pelo menos 50 €.',url:inviteUrl});}catch{}}else await copy(inviteUrl);}

  const achievements = useAchievementProfile(uid);
  const [campaignRecord,setCampaignRecord]=useState<{uid:string;items:(Coupon&{access:string;remaining:number})[];error?:boolean}|null>(null);
  const campaigns=campaignRecord?.uid===uid?campaignRecord?.items??[]:[];
  useEffect(()=>{let active=true;setCampaignRecord(null);if(uid)loyaltyProfileRequest('my_campaigns').then(data=>{if(active)setCampaignRecord({uid,items:data.campaigns||[]});}).catch(()=>{if(active)setCampaignRecord({uid,items:[],error:true});});return()=>{active=false;};},[uid]);
  const [benefitTab,setBenefitTab] = useState<'campaigns'|'support'|'preorders'>('campaigns');
  const [verified, setVerified] = useState<{ uid: string; progress: VerifiedProgress } | null>(null);
  useEffect(() => {
    setVerified(null);
    if (!uid || Date.now() < Date.parse('2027-01-01T00:00:00Z')) return;
    let active = true;
    loadMyLoyaltyProgress().then(data => {
      if (active && data.progress && ACHIEVEMENT_LEVELS.includes(data.progress.projectedTier)) setVerified({ uid, progress: data.progress });
    }).catch(() => { /* Keep real current level; no entitlements from an unavailable service. */ });
    return () => { active = false; };
  }, [uid]);
  useEffect(() => {
    setCoupons(null); setGeneratedCoupon(null); setError(null);
    if (!uid) return;
    return onSnapshot(query(collection(modularDb, 'coupons'), where('userId', '==', uid)), snapshot => {
      setCoupons({ uid, items: snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Coupon)).sort((a, b) => Number(b.isActive) - Number(a.isActive)) });
    }, () => setError('Não foi possível carregar os teus vouchers.'));
  }, [uid]);
  const myCoupons = coupons?.uid === uid ? coupons?.items || [] : [];
  const level = displayedTier(user?.tier, wallet?.tier), Icon = tierIcons[level], points = Math.max(0, user?.loyaltyPoints || 0), spend = Math.max(0, user?.totalSpent || 0);
  const nextTier = level === 'Bronze' ? LOYALTY_TIERS.SILVER : level === 'Prata' ? LOYALTY_TIERS.GOLD : null;
  const confirmed = verified?.uid===uid?verified?.progress:undefined;
  const nextLevel = ACHIEVEMENT_LEVELS[ACHIEVEMENT_LEVELS.indexOf(level)+1] ?? null;
  const nextProgress = nextTier ? progressBetween(spend,level === 'Prata' ? LOYALTY_TIERS.SILVER.threshold : 0,nextTier.threshold)
    : confirmed?.projectedTier === level && confirmed?.nextTier === nextLevel ? confirmed.progress : 0;
  const journey = journeyProgress(level, nextProgress);
  async function handleRedeem(reward: typeof REWARDS[number]) {
    if (!user || loading || points < reward.points) return;
    setLoading(true); setError(null); setGeneratedCoupon(null);
    try {
      const result = await redeemLoyaltyReward(reward.id);
      onUpdateUser({ loyaltyPoints: Number(result.loyaltyPoints || 0), pointsHistory: Array.isArray(result.pointsHistory) ? result.pointsHistory : user.pointsHistory });
      setGeneratedCoupon(result.code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível gerar o voucher.');
    } finally { setLoading(false); }
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(value); } catch { setError('Não foi possível copiar.'); }
  }
  async function share() {
    const url = uid ? `${SHARE_URL}/#/?ref=${uid}` : `${SHARE_URL}/allpoints`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Clube AllPoints', text: uid ? 'Entra na All-Shop através do meu link e ganha 25 pontos de boas-vindas.' : 'Descobre o Clube AllPoints da All-Shop.', url }); } catch { /* User cancelled. */ }
    } else await copy(url);
  }
  return <div className={`lp-app lp-store ${isEmbedded ? 'lp-compact' : ''}`}>
    <div className="lp-page-title"><div><div className="lp-club-title"><Coins size={22}/> Clube AllPoints</div><h1>{user ? `Olá, ${(user.name || 'Cliente').split(' ')[0]}.` : 'A tua fidelidade conta.'}</h1><p>Mais vantagens em cada compra. A tua fidelidade conta.</p></div>{!user && <button className="lp-btn primary" onClick={onOpenLogin}>Entrar <ArrowRight size={18}/></button>}</div>
    {user && <section className="lp-hero" style={tierStyle(level)}>
      <div className="lp-hero-main"><div className="lp-emblem"><Icon size={45} strokeWidth={1.7}/></div><div><div className="lp-hero-kicker">O teu nível atual</div><h2>{level}</h2><p>Já és membro {level}. As tuas vantagens atuais mantêm-se.</p></div></div>
      <div className="lp-hero-progress"><div><strong>{journey.nextTier ? `Próximo nível: ${journey.nextTier}${!launched&&journey.index>=2?' · 2027':''}` : 'Nível máximo atingido'}</strong><span>{journey.overall}% do percurso</span></div><div className="lp-progress lp-journey-track" role="progressbar" aria-label="Percurso completo de fidelização" aria-valuetext={`${level} conquistado · ${journey.overall}% do percurso`} aria-valuenow={journey.overall} aria-valuemin={0} aria-valuemax={100}><i style={{width:`${journey.overall}%`}}/>{ACHIEVEMENT_LEVELS.map((tier,index)=><b key={tier} className={index<=journey.index?'reached':''} style={{left:`${index/(ACHIEVEMENT_LEVELS.length-1)*100}%`}}/>)}</div><div className="lp-level-labels lp-journey-labels">{ACHIEVEMENT_LEVELS.map((tier,index)=><span key={tier} className={index<=journey.index?'reached':''} aria-current={index===journey.index?'step':undefined} style={{left:`${index/(ACHIEVEMENT_LEVELS.length-1)*100}%`}}>{tier}</span>)}</div><p>{journey.nextTier&&<strong>{journey.nextProgress}% para {journey.nextTier}. </strong>}{!journey.nextTier?'Conquistaste todos os escalões.':nextTier ? `Faltam ${money(Math.max(0, nextTier.threshold - spend))} em compras.` : confirmed?.confirmedOrders ? 'Progresso calculado a partir das compras elegíveis confirmadas.' : 'Manténs o teu escalão. A progressão superior conta a partir de 2027.'}</p></div>
      <div className="lp-hero-stats"><div><small>Total de compras acumuladas</small><strong>{money(spend)}</strong></div><div><small>Multiplicador AllPoints</small><strong>{multiplier(level)}×</strong></div></div>
    </section>}
    <div className="lp-wallets">
      <section className="lp-card lp-wallet points"><div className="lp-wallet-top"><div className="lp-round-icon amber"><Gift size={25}/></div><span>ALLPOINTS</span></div><p className="lp-wallet-number">{user ? integer(points) : '—'}<small>pontos</small></p><p>Pontos para trocar por vouchers e benefícios.</p><button className="lp-inline-link" onClick={() => document.getElementById('recompensas')?.scrollIntoView({behavior: 'smooth'})}>Ver recompensas <ArrowRight size={16}/></button></section>
      <section className="lp-card lp-wallet coin"><div className="lp-wallet-top"><div className="lp-round-icon blue"><Coins size={25}/></div><span>ALLCOINS</span><span className="lp-chip">Benefício Mestre</span></div><p className="lp-wallet-number">{wallet?coins(wallet.balanceCents):launched?'—':'0,00'}<small>AllCoins</small></p><p>1 AllCoin = 1 € de desconto em produtos. Recompensas confirmadas após validação e pelo menos 14 dias da entrega.</p>{walletRecord?.error&&<p role="alert">{walletRecord.error}</p>}{wallet?.active?<button className="lp-inline-link" onClick={()=>{window.location.hash='/';setTimeout(()=>document.getElementById('products')?.scrollIntoView({behavior:'smooth'}),150);}}>Utilizar numa compra <ArrowRight size={16}/></button>:<div className="lp-inline-link"><Lock size={16}/> {launched?(programActive?'Programa 2027 ativo · inicia sessão para consultar':uid?'Programa ainda não ativo':'Inicia sessão para consultar'):'Previsto a partir de 01/01/2027 · sujeito a ativação'}</div>}</section>
    </div>
    <TierCards user={user} level={level} launched={launched} medals={achievements.profile?.medals??[]} verified={verified?.uid === uid ? verified?.progress : undefined}/>
    {user&&<AchievementCollection user={{...user,tier:level}} state={achievements}/>}
    <section className="lp-card"><Heading title="Os teus benefícios" detail="Usa as ofertas, pede ajuda e participa nas pré-reservas do teu escalão."/>
      <div className="lp-benefit-tabs" role="tablist" aria-label="Benefícios">
        {([{id:'campaigns',label:'Campanhas e recompensas',icon:Ticket},{id:'support',label:'Atendimento',icon:ShieldCheck},{id:'preorders',label:'Pré-reservas',icon:Gift}] as const).map(tab=><button type="button" key={tab.id} role="tab" aria-selected={benefitTab===tab.id} className={'lp-btn '+(benefitTab===tab.id?'primary':'secondary')} onClick={()=>setBenefitTab(tab.id)}><tab.icon size={18}/>{tab.label}</button>)}
      </div>
      <div role="tabpanel">
        {benefitTab==='campaigns'&&<><p className="lp-muted">As campanhas aparecem conforme o teu escalão confirmado e a disponibilidade. O acesso antecipado aplica-se às campanhas selecionadas. Consulta os limites e a elegibilidade de cada oferta.</p>
          {uid&&(!campaignRecord||campaignRecord.uid!==uid)?<p role="status">A carregar campanhas…</p>:campaignRecord?.error?<p role="alert" className="lp-error">Não foi possível carregar as campanhas. Atualiza a página para tentar novamente.</p>:null}
          {[...campaigns,...myCoupons.filter(coupon=>couponAvailable(coupon)&&!coupon.loyaltyCampaign)].length?<div className="lp-campaign-grid">{[...campaigns,...myCoupons.filter(coupon=>couponAvailable(coupon)&&!coupon.loyaltyCampaign)].map(coupon=><article className="lp-reward" key={coupon.id}><h3>{coupon.loyaltyCampaign?.title||coupon.code}</h3><p>{coupon.type==='PERCENTAGE'?`${coupon.value}% de desconto`:money(coupon.value)+' de desconto'}{coupon.maxDiscount?` · até ${money(coupon.maxDiscount)}`:''}</p><p>{'access' in coupon&&coupon.access==='early'?'Acesso antecipado · ':''}Mínimo {money(coupon.minPurchase||0)}{coupon.loyaltyCampaign?.excludeFilaments?' · Exclui filamentos':''}</p>{coupon.loyaltyCampaign&&<><p>{coupon.loyaltyCampaign.category||'Produtos elegíveis'} · {'remaining' in coupon?String(coupon.remaining):coupon.loyaltyCampaign.perCustomerLimit} utilização(ões) restante(s){coupon.loyaltyCampaign.pointsCost? ` · ${coupon.loyaltyCampaign.pointsCost} AllPoints`:''}</p><p>Até {new Date(coupon.loyaltyCampaign.endsAt).toLocaleDateString('pt-PT')}</p></>}<button className="lp-btn primary small" onClick={()=>{localStorage.setItem('allshop_campaign',coupon.code);void copy(coupon.code);window.location.hash='/';}}>{coupon.loyaltyCampaign?.pointsCost?'Usar recompensa':'Usar oferta'}</button></article>)}</div>:<div className="lp-empty"><Gift size={24}/><p>{!uid?'Inicia sessão para consultar as tuas campanhas.':campaignRecord?.error?'Os vouchers que já tens continuam disponíveis na tua conta.':!campaignRecord?'A carregar as tuas campanhas…':'Não tens campanhas ou vouchers disponíveis neste momento.'}</p><button className="lp-btn secondary" onClick={()=>document.getElementById('recompensas')?.scrollIntoView({behavior:'smooth'})}>Ver recompensas</button></div>}</>}
        {benefitTab==='support'&&<div className="lp-reward"><h3>Atendimento</h3><p>Pede ajuda à nossa equipa. Os pedidos de atendimento ficam na tua conta.</p><p>{ACHIEVEMENT_LEVELS.indexOf(level)>=2?'Tens prioridade na gestão dos pedidos de atendimento, sem prazo de resposta garantido.':'Desbloqueia atendimento prioritário ao atingir Ouro.'}</p><button className="lp-btn primary small" onClick={()=>{if(!user)onOpenLogin();else window.location.hash='account?tab=support';}}>Abrir suporte <ArrowRight size={16}/></button></div>}
        {benefitTab==='preorders'&&<div className="lp-reward"><h3>Pré-reservas</h3><p>Consulta os produtos disponíveis para pré-reserva. {ACHIEVEMENT_LEVELS.indexOf(level)>=4?'Tens prioridade na gestão das pré-reservas, sujeita à disponibilidade e ao stock.':'Desbloqueia prioridade quando atingires Diamante.'}</p><button className="lp-btn primary small" onClick={()=>{window.location.hash='/';setTimeout(()=>document.getElementById('products')?.scrollIntoView({behavior:'smooth'}),150);}}>Ver produtos <ArrowRight size={16}/></button></div>}
      </div>
    </section>
    <section id="recompensas" className="lp-card lp-stack">
      <Heading title="Trocar AllPoints" detail="Os teus pontos continuam a dar acesso aos vouchers de sempre."/>
      {generatedCoupon && <div className="lp-note" role="status"><Check size={18}/><span>Voucher gerado: <strong>{generatedCoupon}</strong></span><button aria-label="Copiar voucher" className="lp-btn secondary small" onClick={() => void copy(generatedCoupon)}><Copy size={16}/>{copied === generatedCoupon ? 'Copiado' : 'Copiar'}</button></div>}
      {error && <p className="lp-error" role="alert">{error}</p>}
      <div className="lp-reward-grid">{REWARDS.map(reward => <article className="lp-reward" key={reward.id}><Ticket size={22}/><h3>{reward.label}</h3><p>{reward.desc}</p><div className="lp-reward-bottom"><strong>{integer(reward.points)} pts</strong><button className="lp-btn secondary small" disabled={loading || !user || points < reward.points} onClick={() => void handleRedeem(reward)}>{loading ? <Loader2 className="animate-spin" size={16}/> : 'Trocar'}</button></div></article>)}</div>
      {myCoupons.length > 0 && <div className="lp-vouchers"><h3>Os meus vouchers</h3>{couponSharingEnabled&&<p>Podes partilhar os teus vouchers. Cada código pode ser utilizado uma única vez.</p>}{myCoupons.map(coupon => <div key={coupon.id}><Ticket size={16}/><span><strong>{coupon.code}</strong><small>{coupon.type === 'PERCENTAGE' ? `${coupon.value}% de desconto` : money(coupon.value) + ' de desconto'}</small></span><span className="lp-chip">{couponAvailable(coupon) ? 'Ativo' : 'Utilizado'}</span>{couponAvailable(coupon) && <button className="lp-btn secondary small" aria-label={`Copiar ${coupon.code}`} onClick={() => void copy(coupon.code)}><Copy size={15}/>{copied === coupon.code ? 'Copiado' : 'Copiar'}</button>}</div>)}</div>}
    </section>
    <section className="lp-card lp-ambassador"><div className="lp-ambassador-header"><div className="lp-round-icon purple"><UsersRound size={23}/></div><div><h2>Programa de afiliados All-Shop</h2><p>{programActive?'Convida novos clientes e ganha AllCoins pelas suas compras elegíveis.':'Convida novos clientes e, quando o programa estiver ativo, ganha AllCoins pelas suas compras elegíveis.'}</p></div><span className="lp-chip">Mestre</span></div><p className="lp-muted">{programActive?'Programa ativo: adesão opcional para membros Mestre.':launched?'Programa ainda não ativo.':'Previsto a partir de 01/01/2027 · sujeito a ativação.'}</p>{wallet?.active&&level==='Mestre'&&<label className="lp-note"><input type="checkbox" checked={wallet.ambassadorActive} disabled={loading} onChange={e=>void toggleAmbassador(e.target.checked)}/> Queres ser afiliado?</label>}{wallet?.ambassadorActive&&wallet.code&&<><div className="lp-note"><div><small>O teu código de recomendação</small><h3>{wallet.code}</h3></div><button className="lp-btn secondary" onClick={()=>void shareAmbassador()}><Share2 size={16}/> Partilhar link</button></div><div className="lp-reward-grid"><article className="lp-reward"><p>Clientes associados</p><h3>{wallet.referredCustomers}</h3><small>{wallet.pendingReferrals} por qualificar</small></article><article className="lp-reward"><p>Compras recomendadas</p><h3>{money(wallet.referredPaidCents/100)}</h3></article><article className="lp-reward"><p>AllCoins por recomendação</p><h3>{coins(wallet.referredCoinsCents)}</h3></article></div></>}{wallet?.pendingInvite&&<p>Convite recebido: a ligação é confirmada após a primeira compra elegível.</p>}{wallet?.associated&&<p>O teu convite está confirmado.</p>}<div className="lp-note"><ShieldCheck size={18}/><span>1% da contribuição da venda nas compras elegíveis dos clientes associados, enquanto fores afiliado Mestre ativo. O convidado recebe 100 AllPoints uma única vez após confirmar a primeira compra elegível de pelo menos 50 € em produtos, após descontos e sem portes. A ligação mantém-se após qualificação; não é necessário repetir o código. A confirmação exige validação dos custos, margem e pelo menos 14 dias após a entrega. Sem comissões indiretas nem recompensas retroativas.</span></div></section>
    <section className="lp-card"><Heading title="Movimentos de AllCoins" detail="Histórico de créditos, utilizações e devoluções."/> {wallet?.movements.length?<div className="lp-vouchers">{wallet.movements.map(m=><div key={m.id}><History size={18}/><span><strong>{m.kind.startsWith('reversao')?'Reversão de recompensa':m.kind.startsWith('compra')?'Recompensa pessoal':m.kind.startsWith('recomendacao')?'Recomendação direta':m.kind.startsWith('reposicao')?'Reposição por cancelamento / devolução':'Utilização de AllCoins'} {m.orderId?' · #'+m.orderId:''}</strong><small>{new Date(m.date).toLocaleDateString('pt-PT')}</small></span><strong>{m.cents>0?'+':''}{coins(m.cents)}</strong></div>)}</div>:<div className="lp-empty"><History size={25}/><p>{walletRecord?.error||(!launched?'A carteira está prevista para 2027.':'Ainda não existem movimentos de AllCoins.')}</p></div>}</section>
    <section className="lp-card"><Heading title="Como ganhar AllPoints atualmente"/>
      <div className="lp-benefits-grid">
        <article className="lp-reward"><Gift size={22}/><h3>Faça compras</h3><p>1 ponto por euro elegível no Bronze, 1,25× na Prata e 1,5× desde Ouro.</p></article>
        <article className="lp-reward"><Star size={22}/><h3>Avalie produtos</h3><p>15 pontos por avaliação, 30 se incluir foto.</p></article>
        <article className="lp-reward"><Share2 size={22}/><h3>Partilhe produtos</h3><p>Ganhe 5 AllPoints uma vez por dia ao partilhar um produto.</p></article>
        <article className="lp-reward"><Calendar size={22}/><h3>Aniversário</h3><p>100 pontos atribuídos automaticamente no aniversário, uma vez por ano, com a data de nascimento registada. Não é necessário iniciar sessão nesse dia. A data é opcional e pode ser guardada em Meu Perfil.</p>{user && !hasBirthday(user.birthday) && <a href="#account?tab=profile" className="lp-inline-link mt-3">Registar data de nascimento <ArrowRight size={16}/></a>}</article>
        {!launched&&<article className="lp-reward"><Share2 size={22}/><h3>Convide amigos</h3><p>Programa atual: 50 pontos para quem convida e 25 para o novo cliente, após confirmar o email e iniciar sessão até ao final de 2026.</p><button className="lp-inline-link" onClick={() => void share()}>{copied.startsWith(SHARE_URL) ? 'Link copiado' : 'Partilhar convite'} <ArrowRight size={16}/></button></article>}
      </div>
    </section>
    <p className="lp-disclosure"><ShieldCheck size={16}/> Os AllCoins são descontos de loja, não dinheiro. Não podem ser comprados, transferidos nem levantados, nem utilizados juntamente com cupões, incluindo vouchers AllPoints. A recompensa pessoal corresponde a 1% do valor pago pelos produtos elegíveis, sem portes e após descontos; a de recomendação é 1% da contribuição real da venda. Aplicam-se a margem mínima e a validação dos custos. O novo programa não atribui recompensas a encomendas anteriores a 01/01/2027.</p>
    <p className="lp-disclosure"><a href="#terms" className="lp-inline-link">Consultar o regulamento completo do Clube AllPoints <ArrowRight size={16}/></a></p>
  </div>;
}
