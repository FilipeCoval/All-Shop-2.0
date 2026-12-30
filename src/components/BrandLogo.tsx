import { storeImage, storeImageSet } from '../../src/domain/storeImages';
import { LOGO_DARK_URL, LOGO_URL, STORE_NAME } from '../../constants';

export function BrandLogo({ className = '', dark = false }: { className?: string; dark?: boolean }) {
  return (
    <img
      src={storeImage(dark ? LOGO_DARK_URL : LOGO_URL)} loading="lazy" decoding="async"
      className={`allshop-logo ${className}`.trim()}
      alt={STORE_NAME}
    />
  );
}
