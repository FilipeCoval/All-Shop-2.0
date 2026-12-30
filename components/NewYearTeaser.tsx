import React from 'react';

/** A self-contained carousel slide, independent of the new loyalty functionality. */
export default function NewYearTeaser() {
  return (
    <div
      data-testid="new-year-teaser"
      className="relative isolate flex w-full flex-1 flex-col overflow-hidden bg-[#111b2b] text-white"
      style={{ backgroundImage: 'radial-gradient(ellipse at 86% 20%, #713619 0%, transparent 46%), linear-gradient(110deg, #0b1423 0%, #142238 67%, #321d1b 100%)' }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-[5%] w-[42%] min-w-[160px] overflow-hidden">
        <div className="absolute -right-7 top-1/2 h-52 w-52 -translate-y-1/2 rotate-[-24deg] rounded-[36%] border border-orange-300/15 md:h-80 md:w-80" />
        <div className="absolute right-8 top-1/2 h-52 w-52 -translate-y-1/2 rotate-[-24deg] rounded-[36%] border border-orange-200/10 md:h-80 md:w-80" />
        <div className="absolute right-0 top-1/2 h-36 w-36 -translate-y-1/2 rounded-full bg-orange-500/15 blur-3xl md:h-56 md:w-56" />
      </div>
      <div className="relative mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-5 py-5 text-center sm:px-8 md:py-7">
        <h2 className="text-xl font-extrabold leading-tight tracking-tight text-white sm:text-2xl md:text-4xl lg:text-5xl">
          <span className="text-orange-300">2027</span> — Um novo nível está a chegar.
        </h2>
        <p className="mt-2 max-w-2xl text-xs leading-snug text-slate-200 sm:text-sm md:mt-4 md:text-lg">
          Novos desafios. Mais vantagens. Novas formas de recompensar a tua fidelidade.
        </p>
        <p className="mt-1.5 text-xs leading-snug text-slate-200 sm:text-sm md:mt-3 md:text-lg">
          A tua experiência All-Shop está prestes a mudar.
        </p>
        <p className="mt-3 flex items-center gap-2 text-sm font-bold text-orange-300 md:mt-5 md:text-xl">
          <span aria-hidden="true" className="h-[2px] w-5 shrink-0 rounded-full bg-orange-400 shadow-[0_0_10px_#f97316]" />
          Brevemente...
          <span aria-hidden="true" className="h-[2px] w-5 shrink-0 rounded-full bg-orange-400 shadow-[0_0_10px_#f97316]" />
        </p>
      </div>
    </div>
  );
}
