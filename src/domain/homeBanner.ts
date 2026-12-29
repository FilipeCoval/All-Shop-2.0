import { storeImage, storeImageSet } from './storeImages';

// Keep the opening photograph and its responsive preload in one place.
export const HOME_FIRST_BANNER_IMAGE = 'https://gadget99.com.bd/wp-content/uploads/2025/04/Xiaomi-TV-Box-S-3rd-Gen-4K-UHD-image-quality.jpg';
export const HOME_FIRST_BANNER_ID = 1;

const escapeAttr = (value: string) => value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');

// Injected in the home-specific SEO block, which dynamic catalog/product
// responses replace. The browser discovers the real opening image in HTML.
export function homeBannerPreloadHtml() {
  const src = storeImage(HOME_FIRST_BANNER_IMAGE, true);
  const srcSet = storeImageSet(HOME_FIRST_BANNER_IMAGE);
  return '<link id="home-hero-preload" rel="preload" as="image" href="' + escapeAttr(src) + '"' +
    (srcSet ? ' imagesrcset="' + escapeAttr(srcSet) + '" imagesizes="100vw"' : '') +
    ' fetchpriority="high">';
}

// Warm just the next photographic slide, not the whole carousel.
export function upcomingBannerImage(slides: readonly {image?: string}[], active: number): string | undefined {
  return slides.length > 1 ? slides[(active + 1) % slides.length]?.image : undefined;
}
