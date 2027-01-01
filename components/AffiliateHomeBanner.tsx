import { ArrowRight, Award, Coins, Gift, UsersRound } from 'lucide-react';
import { AFFILIATE_HOME_BANNERS } from '../src/domain/homeBanner';

export default function AffiliateHomeBanner({ kind, active, onActivate }: {
  kind: 'program' | 'invite'; active: boolean; onActivate: () => void;
}) {
  const banner = AFFILIATE_HOME_BANNERS.find(banner => banner.affiliate === kind)!;
  const program = kind === 'program';
  return <div data-testid={`affiliate-banner-${kind}`} className="relative isolate flex w-full flex-1 overflow-hidden bg-[#101b2c] text-white"
    style={{ backgroundImage: program
      ? 'radial-gradient(ellipse at 87% 35%, #663619 0%, transparent 52%), linear-gradient(110deg, #0b1423, #142238)'
      : 'radial-gradient(ellipse at 87% 35%, #254e63 0%, transparent 52%), linear-gradient(110deg, #0b1423, #142238)' }}>
    <div aria-hidden="true" className="pointer-events-none absolute -right-24 top-1/2 h-80 w-80 -translate-y-1/2 rotate-12 rounded-[30%] border border-white/10 md:right-16 md:h-[420px] md:w-[420px]" />
    <div className="relative mx-auto flex w-full max-w-6xl items-center justify-between gap-10 px-5 py-6 md:px-8 md:py-7">
      <div className="mx-auto flex max-w-2xl flex-col items-center text-center lg:mx-0 lg:items-start lg:text-left">
        <span className={`mb-3 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${program ? 'text-orange-200' : 'text-cyan-200'}`}><UsersRound size={14}/>{program ? 'Programa de afiliados' : 'Um convite, mais vantagens'}</span>
        <h2 className="text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl md:text-4xl lg:text-5xl">{banner.title}</h2>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-200 md:text-lg">{banner.subtitle}</p>
        <button type="button" tabIndex={active ? 0 : -1} onClick={() => { if (active) onActivate(); }} className={`mt-4 inline-flex min-h-11 items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold shadow-lg md:mt-5 md:px-6 ${program ? 'bg-orange-400 text-slate-950 hover:bg-orange-300' : 'bg-white text-slate-950 hover:bg-cyan-50'}`}>{banner.cta}<ArrowRight size={17}/></button>
        <p className="mt-3 max-w-xl text-[11px] leading-relaxed text-slate-300">{program ? 'Recompensas sujeitas às condições e à validação do programa.' : 'Bónus para novos clientes convidados. Sujeito às condições e à validação do programa.'}</p>
      </div>
      <div aria-hidden="true" className="hidden w-60 shrink-0 flex-col items-center gap-4 lg:flex">
        <div className={`flex h-24 w-24 items-center justify-center rounded-3xl border shadow-2xl ${program ? 'border-orange-200/30 bg-orange-400/15 text-orange-200' : 'border-cyan-200/30 bg-cyan-400/10 text-cyan-100'}`}>{program ? <Award size={48} strokeWidth={1.4}/> : <Gift size={48} strokeWidth={1.4}/>}</div>
        <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/5"><UsersRound size={23}/></span><span className="h-px w-9 bg-white/30"/><span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/5"><Coins size={23}/></span></div>
        <span className="text-sm font-bold tracking-wide text-slate-200">{program ? 'Mestre · Recomenda · Ganha' : '100 AllPoints · Primeira compra elegível'}</span>
      </div>
    </div>
  </div>;
}
