import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';

/** Request optional third-party images only when their fixed-size slot is visible. */
export function DeferredImage({ src, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const element = useRef<HTMLImageElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!('IntersectionObserver' in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    });
    if (element.current) observer.observe(element.current);
    return () => observer.disconnect();
  }, []);
  return <img {...props} ref={element} src={visible ? src : undefined} loading="lazy" decoding="async" />;
}
