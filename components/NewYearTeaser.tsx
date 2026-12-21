import React from 'react';

/** A self-contained announcement, independent of the new loyalty functionality. */
export default function NewYearTeaser() {
  return (
    <section
      aria-labelledby="new-year-teaser-title"
      data-testid="new-year-teaser"
      className="relative isolate overflow-hidden border-b border-orange-400/25 bg-[#111b2b] text-white"
      style={{ backgroundImage: 'radial-gradient(ellipse at 86% 20%, #713619 0%, transparent 46%), linear-gradient(110deg, #0b1423 0%, #142238 67%, #321d1b 100%)' }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-[5%] w-[42%] min-w-[160px] overflow-hidden">
        <div className="absolute -right-7 top-1/2 h-52 w-52 -translate-y-1/2 rotate-[-24deg] rounded-[36%] border border-orange-300/15 md:h-80 md:w-80" />
        <div className="absolute right-8 top-1/2 h-52 w-52 -translate-y-1/2 rotate-[-24deg] rounded-[36%] border border-orange-200/10 md:h-80 md:w-80" />
        <div className="absolute right-0 top-1/2 h-36 w-36 -translate-y-1/2 rounded-full bg-orange-500/15 blur-3xl md:h-56 md:w-56" />
      </div>
      <div className="relative mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-5 sm:px-8 sm:py-6 lg:gap-10 lg:px-10 lg:py-7">
        <div className="min-w-0">
          <div className="mb-1.5 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-orange-300 sm:text-xs">
            <span aria-hidden="true" className="h-[2px] w-5 shrink-0 rounded-full bg-orange-400 shadow-[0_0_10px_#f97316]" />
            Em breve
          </div>
          <h2 id="new-year-teaser-title" className="text-xl font-extrabold leading-tight tracking-tight text-white sm:text-2xl lg:text-3xl">
            Um novo nível está a chegar.
          </h2>
          <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-slate-200 sm:text-sm lg:text-base">
            Mais vantagens. Novas formas de recompensar a tua fidelidade.
          </p>
        </div>
        <div className="relative flex shrink-0 flex-col items-center justify-center pl-1 sm:pl-5">
          <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-orange-200 sm:text-xs sm:tracking-[0.35em]">Janeiro</span>
          <span
            className="bg-gradient-to-b from-white via-orange-200 to-orange-500 bg-clip-text text-[clamp(2rem,6.6vw,5.6rem)] font-black leading-[1.05] tracking-[-0.075em] text-transparent drop-shadow-[0_3px_14px_rgba(249,115,22,0.2)]"
          >2027</span>
        </div>
      </div>
    </section>
  );
}
