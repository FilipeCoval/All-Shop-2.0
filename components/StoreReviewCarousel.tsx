import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { AchievementBadges } from '../src/features/achievements/AchievementBadge';
import type { AnnualAchievement } from '../src/domain/annualAchievements';

export type StoreReview = { name: string; overall: number; response: number; shipping: number; comment: string; date: string; medals?: AnnualAchievement[] };
type Position = { first: number; visible: number };
export function reviewWindow(count: number, width: number, cardWidth: number, gap: number, scrollLeft: number): Position {
  const step = cardWidth + gap;
  if (!count || step <= 0) return { first: 0, visible: 0 };
  const visible = Math.max(1, Math.min(count, Math.round((width + gap) / step)));
  const first = Math.max(0, Math.min(count - visible, Math.round(scrollLeft / step)));
  return { first, visible };
}

export function ReviewComment({comment}: {comment:string}) {
  const id = useId();
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [expanded,setExpanded] = useState(false);
  const [overflow,setOverflow] = useState(false);
  useEffect(()=>{
    if(expanded)return;
    const element = paragraph.current;
    if(!element)return;
    const measure=()=>setOverflow(element.scrollHeight>element.clientHeight+1);
    measure();
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);
    observer?.observe(element);
    window.addEventListener('resize',measure);
    return ()=>{observer?.disconnect();window.removeEventListener('resize',measure);};
  },[comment,expanded]);
  return <div className="mb-3">
    <p id={id} ref={paragraph} className={`break-words text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line [overflow-wrap:anywhere] ${expanded?'':'line-clamp-3'}`}>{comment || 'Avaliação sem comentário escrito.'}</p>
    {(overflow||expanded)&&<button type="button" className="mt-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400" aria-controls={id} aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>{expanded?'Ver menos':'Ver mais'}</button>}
  </div>;
}
export default function StoreReviewCarousel({ reviews }: { reviews: StoreReview[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Position>({ first: 0, visible: 1 });
  const measure = useCallback(() => {
    const element = track.current, card = element?.firstElementChild;
    if (!element || !card || !reviews.length) return;
    const gap = parseFloat(getComputedStyle(element).columnGap) || 0;
    const { first, visible } = reviewWindow(reviews.length, element.clientWidth, card.getBoundingClientRect().width, gap, element.scrollLeft);
    if (!visible) return;
    setPosition(previous => previous.first === first && previous.visible === visible ? previous : { first, visible });
  }, [reviews.length]);

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, [measure]);

  const navigate = (direction: number) => {
    const element = track.current, card = element?.firstElementChild;
    if (!element || !card) return;
    const gap = parseFloat(getComputedStyle(element).columnGap) || 0;
    const step = card.getBoundingClientRect().width + gap;
    const next = Math.max(0, Math.min(reviews.length - position.visible, position.first + direction));
    element.scrollTo({ left: next * step, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };

  const last = Math.min(reviews.length, position.first + position.visible);
  const hasNavigation = reviews.length > position.visible;
  const buttonClass = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:cursor-default disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';
  const reviewCount = reviews.length === 1 ? '1 avaliação recente' : `${reviews.length} avaliações recentes`;
  return <div className="mx-auto max-w-6xl">
    <div ref={track} role="region" aria-roledescription="carrossel" aria-label="Todas as avaliações recentes da loja" tabIndex={hasNavigation ? 0 : undefined}
      className="no-scrollbar grid items-start auto-cols-[100%] grid-flow-col snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain rounded-2xl md:auto-cols-[calc((100%_-_2rem)/3)]"
      data-testid="store-review-track" onScroll={measure}
      onKeyDown={e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); navigate(e.key === 'ArrowRight' ? 1 : -1); } }}>
      {reviews.map((review, index) => <article key={`${review.date}-${index}`} aria-label={`Avaliação ${index + 1} de ${reviews.length}`} className="flex min-h-[170px] min-w-0 snap-start flex-col rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-800">
        <div className="mb-2 flex text-amber-500" aria-label={`${review.overall} de 5 estrelas`}>{[1, 2, 3, 4, 5].map(score => <Star key={score} size={16} fill={score <= review.overall ? 'currentColor' : 'none'} />)}</div>
        <ReviewComment comment={review.comment}/>
        <small className="mt-auto break-words font-semibold text-slate-500 dark:text-slate-400">{review.name} · compra verificada</small>{!!review.medals?.length&&<AchievementBadges medals={review.medals}/>}
      </article>)}
    </div>
    <div className="mt-4 flex min-w-0 items-center justify-center gap-4">
      {hasNavigation && <button type="button" className={buttonClass} aria-label="Avaliação anterior" disabled={position.first === 0} onClick={() => navigate(-1)}><ChevronLeft size={20}/></button>}
      <p className="text-center text-xs text-slate-500 dark:text-slate-400" role="status">{hasNavigation ? `${position.first + 1}${last > position.first + 1 ? '–' + last : ''} de ${reviews.length} avaliações` : `${reviewCount} da loja`}</p>
      {hasNavigation && <button type="button" className={buttonClass} aria-label="Avaliação seguinte" disabled={last >= reviews.length} onClick={() => navigate(1)}><ChevronRight size={20}/></button>}
    </div>
  </div>;
}
