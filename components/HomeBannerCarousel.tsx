import { storeImage, storeImageSet } from '../src/domain/storeImages';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import NewYearTeaser from './NewYearTeaser';
import { upcomingBannerImage } from '../src/domain/homeBanner';

export type HomeBannerSlide = { id: number; title: string } & (
  { teaser: true } | { filamentTeaser: true } | { subtitle: string; cta: string; image: string; linkProductId?: number; category?: string; action?: () => void }
);
type Gesture = { id: number; x: number; y: number };
export function bannerGesture(dx: number, dy: number) {
  return { suppressClick: Math.abs(dx) > 14 || Math.abs(dy) > 14,
    direction: Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.25 ? (dx < 0 ? 1 : -1) : 0 };
}

export default function HomeBannerCarousel({ slides, onActivate }: {
  slides: HomeBannerSlide[]; onActivate: (slide: HomeBannerSlide) => void;
}) {
  const [current, setCurrent] = useState(0);
  const [pressing, setPressing] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [requestedImages, setRequestedImages] = useState<Set<string>>(() => new Set());
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const count = slides.length;
  const active = count ? current % count : 0;
  const move = (direction: number) => setCurrent(index => count ? ((index % count) + direction + count) % count : 0);

  useEffect(() => {
    if (count < 2 || pressing || keyboardFocus || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setTimeout(() => setCurrent((active + 1) % count), 'teaser' in slides[active] ? 8000 : 6000);
    return () => window.clearTimeout(timer);
  }, [active, count, pressing, keyboardFocus, slides[active]?.id]);

  const activeSlide = slides[active];
  const activeImage = activeSlide && 'image' in activeSlide ? activeSlide.image : undefined;
  const nextImage = upcomingBannerImage(slides.map(slide => 'image' in slide ? { image: slide.image } : {}), active);
  useEffect(() => {
    const remember = (src: string) => setRequestedImages(previous => previous.has(src) ? previous : new Set([...previous, src]));
    if (activeImage) remember(activeImage);
    // Warm the next photograph before switching, at low priority and after
    // initial visible content. Keep previously loaded images for revisits.
    if (!nextImage || nextImage === activeImage) return;
    const timer = window.setTimeout(() => remember(nextImage), 1500);
    return () => window.clearTimeout(timer);
  }, [activeImage, nextImage]);

  if (!count) return null;
  const buttonClass = 'flex h-11 min-w-11 items-center justify-center rounded-full text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-white';
  return (
    <section aria-label="Destaques da loja" aria-roledescription="carrossel" className="relative isolate w-full overflow-hidden bg-gray-900 shadow-lg"
      style={{ touchAction: 'pan-y pinch-zoom' }}
      onPointerDownCapture={e => {
        if (!e.isPrimary || e.button !== 0) return;
        suppressClick.current = false;
        gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        setPressing(true);
      }}
      onPointerUpCapture={e => {
        const start = gesture.current;
        if (!start || start.id !== e.pointerId) return;
        gesture.current = null; setPressing(false);
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        const result = bannerGesture(dx, dy);
        suppressClick.current = result.suppressClick;
        if (result.direction) move(result.direction);
      }}
      onPointerCancel={e => {
        if (gesture.current?.id !== e.pointerId) return;
        gesture.current = null; suppressClick.current = true; setPressing(false);
      }}
      onPointerLeave={e => {
        if (e.pointerType === 'mouse' && gesture.current?.id === e.pointerId) {
          gesture.current = null; suppressClick.current = true; setPressing(false);
        }
      }}
      onClickCapture={e => {
        if (suppressClick.current) { suppressClick.current = false; e.preventDefault(); e.stopPropagation(); }
      }}
      onFocusCapture={e => { if (e.target.matches(':focus-visible')) setKeyboardFocus(true); }}
      onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) setKeyboardFocus(false); }}
      onKeyDown={e => {
        suppressClick.current = false;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); move(e.key === 'ArrowRight' ? 1 : -1); }
      }}>
      {/* Slides share a grid cell so the tallest slide determines the size. Only
          the active one is visible/interactive. No overlapping cross-fade. */}
      <div className="grid min-h-[236px] md:min-h-[306px]" data-testid="banner-viewport">
        {slides.map((slide, index) => (
          <div key={slide.id} aria-hidden={index !== active} className={`relative col-start-1 row-start-1 flex min-w-0 flex-col overflow-hidden ${index === active ? 'visible' : 'invisible pointer-events-none'}`}>
            {'teaser' in slide ? <NewYearTeaser /> : 'filamentTeaser' in slide ? <div className="relative flex w-full flex-1 flex-col items-center justify-center bg-[#111b2b] px-5 py-8 text-center text-white" style={{backgroundImage:'radial-gradient(ellipse at 80% 20%, #713619 0%, transparent 48%), linear-gradient(110deg, #0b1423, #142238)'}}>
              <span className="text-xs font-bold uppercase tracking-widest text-orange-300">Novidades em breve</span>
              <h2 className="mt-3 text-2xl font-extrabold md:text-4xl">Novas marcas de filamentos estão a chegar</h2>
              <p className="mt-3 max-w-xl text-sm text-slate-200 md:text-lg">Estamos a preparar mais opções para os teus projetos de impressão 3D. Fica atento!</p>
            </div> : <>
              <img src={index === active || requestedImages.has(slide.image) ? storeImage(slide.image, true) : undefined} srcSet={index === active || requestedImages.has(slide.image) ? storeImageSet(slide.image) : undefined} sizes="100vw" decoding="async" {...{fetchpriority: index === active ? "high" : "low"}} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-black/35"/>
              <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-5 py-5 text-center text-white md:px-8 md:py-7">
                <div className="flex max-w-2xl flex-col items-center gap-2.5 md:gap-4">
                  <span className="inline-block w-fit rounded-full border border-white/20 bg-black/40 px-3 py-1 text-[10px] font-bold uppercase tracking-wider shadow-sm backdrop-blur-md md:text-xs">Destaque</span>
                  <h1 className="text-2xl font-extrabold leading-tight text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] sm:text-3xl md:text-4xl lg:text-5xl">{slide.title}</h1>
                  <p className="max-w-lg text-sm font-medium text-white drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)] md:text-lg lg:text-xl">{slide.subtitle}</p>
                  <button type="button" tabIndex={index === active ? 0 : -1} onClick={() => { if (index === active) onActivate(slide); }} className="mt-1 flex items-center gap-2 rounded-full border border-gray-100 bg-white px-5 py-2.5 text-sm font-bold text-gray-900 shadow-xl hover:bg-gray-100 md:mt-3 md:px-6 md:py-3 md:text-base">{slide.cta} <ArrowRight size={18}/></button>
                </div>
              </div>
            </>}
          </div>
        ))}
      </div>
      {/* A separate touch-friendly navigation row, outside the slide/CTA. */}
      {count > 1 && <div className="flex min-h-11 items-center justify-center gap-1 border-t border-white/10 bg-[#111b2b] text-white" data-testid="banner-navigation">
        <button type="button" className={buttonClass} onClick={() => move(-1)} aria-label="Banner anterior"><ChevronLeft size={20}/></button>
        {slides.map((slide, index) => (
          <button key={slide.id} type="button" className={buttonClass} aria-label={`Mostrar banner: ${slide.title}`} aria-current={index === active ? 'true' : undefined} onClick={() => setCurrent(index)}>
            <span aria-hidden="true" className={`block h-2 rounded-full transition-[width,background-color] ${index === active ? 'w-6 bg-white' : 'w-2 bg-white/40'}`}/>
          </button>
        ))}
        <button type="button" className={buttonClass} onClick={() => move(1)} aria-label="Banner seguinte"><ChevronRight size={20}/></button>
      </div>}
    </section>
  );
}
