import { useLayoutEffect, useRef } from 'react';

let initialContent: { route: string; node: HTMLElement } | null = null;

// Capture the trusted, escaped server-rendered element before React's first
// commit. Keep the actual node (including its already-loaded photograph).
export function captureInitialStoreContent(root: HTMLElement, route: string) {
  const product = route.match(/^#product\/(\d+)(?:\?|$)/);
  const expectedPath = product ? '/p/' + product[1] : route.startsWith('#catalog/') ? route.slice(8) : null;
  const marker = document.getElementById(product ? 'server-product-schema' : 'server-category-schema');
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
  const node = root.querySelector<HTMLElement>('main');
  if (!expectedPath || !marker || !canonical || new URL(canonical).pathname !== expectedPath || !node) {
    initialContent = null;
    return;
  }
  node.setAttribute('role','region');
  node.setAttribute('aria-label','Conteúdo inicial do catálogo');
  initialContent = { route, node };
}

export function InitialStoreContent({ route }: { route: string }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (initialContent?.route === route && host.current) host.current.appendChild(initialContent.node);
  }, [route]);
  return <div ref={host} data-initial-store-content={route} />;
}
