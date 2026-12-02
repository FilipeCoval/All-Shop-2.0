import { LOGO_DARK_URL, LOGO_URL, STORE_NAME } from '../../constants';

export function BrandLogo({ className = '', dark = false }: { className?: string; dark?: boolean }) {
  return (
    <img
      src={dark ? LOGO_DARK_URL : LOGO_URL}
      className={`allshop-logo ${className}`.trim()}
      alt={STORE_NAME}
    />
  );
}
