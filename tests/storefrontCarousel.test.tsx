import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import HomeBannerCarousel, { bannerGesture, type HomeBannerSlide } from '../components/HomeBannerCarousel';
import StoreReviewCarousel, { reviewWindow, type StoreReview } from '../components/StoreReviewCarousel';
import { AFFILIATE_HOME_BANNERS } from '../src/domain/homeBanner';

assert.deepEqual(bannerGesture(3, 5), { suppressClick: false, direction: 0 });
assert.deepEqual(bannerGesture(-150, 15), { suppressClick: true, direction: 1 });
assert.deepEqual(bannerGesture(150, 15), { suppressClick: true, direction: -1 });
assert.deepEqual(bannerGesture(15, 150), { suppressClick: true, direction: 0 });
assert.deepEqual(bannerGesture(25, 0), { suppressClick: true, direction: 0 });

const slides: HomeBannerSlide[] = [
  AFFILIATE_HOME_BANNERS[0],
  { id: 1, title: 'Produto A', image: '/example.png', subtitle: 'Descrição', cta: 'Comprar agora', linkProductId: 1 },
  { id: 2, title: 'Campanha', image: '/example.png', subtitle: 'Descrição', cta: 'Ver produtos' },
];
const banner = renderToStaticMarkup(<HomeBannerCarousel slides={slides} onActivate={() => {}} />);
assert.equal((banner.match(/aria-hidden="false"/g) || []).length, 1, 'Only the selected slide is visible');
assert.equal((banner.match(/invisible pointer-events-none/g) || []).length, 2);
assert.equal((banner.match(/aria-current="true"/g) || []).length, 1);
assert.ok(banner.indexOf('data-testid="banner-navigation"') > banner.indexOf('Ver produtos'));
assert.ok(banner.match(/aria-label="Banner anterior"/) && banner.match(/aria-label="Banner seguinte"/));
assert.ok(!banner.includes('transition-opacity'));

const reviews: StoreReview[] = Array.from({ length: 4 }, (_, index) => ({
  name: `Cliente de teste ${index + 1}`, date: String(index), overall: 5, response: 5, shipping: 5, comment: `Comentário de teste ${index + 1}`,
}));
const review = renderToStaticMarkup(<StoreReviewCarousel reviews={reviews} />);
assert.equal((review.match(/<article /g) || []).length, 4);
assert.ok(review.includes('Comentário de teste 4'));
assert.ok(review.includes('Avaliação seguinte') && review.includes('Avaliação anterior'));
assert.deepEqual(reviewWindow(4, 328, 328, 16, 0), { first: 0, visible: 1 });
assert.deepEqual(reviewWindow(4, 328, 328, 16, 1032), { first: 3, visible: 1 });
assert.deepEqual(reviewWindow(4, 1000, (1000-32)/3, 16, 0), { first: 0, visible: 3 });
assert.deepEqual(reviewWindow(4, 1000, (1000-32)/3, 16, (1000-32)/3+16), { first: 1, visible: 3 });
assert.deepEqual(reviewWindow(4, 328, 328, 16, -25), { first: 0, visible: 1 });
assert.deepEqual(reviewWindow(4, 328, 328, 16, 5000), { first: 3, visible: 1 });
console.log('Storefront carousels: swipe vs tap, independent controls, one visible banner, all four reviews, mobile and desktop ranges: OK.');
