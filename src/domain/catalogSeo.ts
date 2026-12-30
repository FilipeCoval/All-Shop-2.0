import type { Product } from '../../types.js';
import { filamentFacets, normalizeCatalogText as norm } from './catalogSearch.js';

type Filter = 'filaments' | 'PLA' | 'PLA+' | 'PETG' | 'matte' | 'silk' | 'multicolor' | 'eryone' | 'sunlu' | 'elegoo' | 'tv';
export type CatalogPage = { path: string; label: string; heading: string; description: string; intro: string; filter: Filter };
export const CATALOG_PAGES: CatalogPage[] = [
  { path:'/filamentos-3d', label:'Filamentos 3D', heading:'Filamentos para impressão 3D', description:'Explore filamentos de impressão 3D em Portugal: PLA, PLA+, PETG, Silk e multicolor. Compare cores, marcas, preços e disponibilidade.', intro:'Escolha o material, acabamento e cor adequados ao seu projeto. Consulte o diâmetro, peso e recomendações de impressão de cada produto antes de comprar.', filter:'filaments' },
  { path:'/filamentos/pla', label:'PLA', heading:'Filamentos PLA', description:'Filamentos PLA para impressão 3D. Consulte as cores, bobines, preços e disponibilidade na All-Shop.', intro:'O PLA é uma escolha versátil para protótipos, decoração e projetos do dia a dia. Compare as bobines e consulte os parâmetros recomendados pelo fabricante.', filter:'PLA' },
  { path:'/filamentos/pla-plus', label:'PLA+', heading:'Filamentos PLA+', description:'Filamentos PLA+ para impressão 3D em Portugal. Compare as opções, cores e disponibilidade na All-Shop.', intro:'As formulações PLA+ variam por fabricante. Consulte as características de cada referência para escolher o material adequado ao seu projeto.', filter:'PLA+' },
  { path:'/filamentos/petg', label:'PETG', heading:'Filamentos PETG', description:'Descubra filamentos PETG para impressão 3D. Consulte marcas, cores, bobines, preços e disponibilidade.', intro:'O PETG é utilizado em projetos funcionais e peças que exigem características diferentes do PLA. Confirme a temperatura do bico e da mesa recomendada para cada bobine.', filter:'PETG' },
  { path:'/filamentos/matte', label:'Matte', heading:'Filamentos Matte', description:'Filamentos 3D com acabamento mate. Consulte as cores, características, preços e disponibilidade da All-Shop.', intro:'O acabamento mate é indicado quando se pretende uma aparência com menor brilho. Consulte o material e as condições de impressão de cada referência.', filter:'matte' },
  { path:'/filamentos/silk', label:'Silk', heading:'Filamentos Silk', description:'Filamentos Silk com acabamento brilhante para impressão 3D. Compare cores e referências disponíveis na All-Shop.', intro:'Os filamentos Silk produzem acabamentos decorativos com brilho. A escolha de temperatura e velocidade depende da composição indicada pelo fabricante.', filter:'silk' },
  { path:'/filamentos/multicolor', label:'Multicolor', heading:'Filamentos Multicolor', description:'Filamentos multicolor para impressão 3D: opções de várias cores e efeitos de transição. Consulte as referências do catálogo.', intro:'Explore filamentos com mais de uma cor ou efeitos rainbow. O aspeto final depende da orientação, geometria e tipo de transição do filamento.', filter:'multicolor' },
  { path:'/marcas/eryone', label:'ERYONE', heading:'Filamentos ERYONE', description:'Consulte a seleção de filamentos ERYONE na All-Shop e a disponibilidade das referências do catálogo.', intro:'Esta página reúne as referências ERYONE quando publicadas no catálogo. Consulte cada ficha para conhecer materiais, cores e características.', filter:'eryone' },
  { path:'/marcas/sunlu', label:'SUNLU', heading:'Filamentos SUNLU', description:'Descubra filamentos SUNLU para impressão 3D. Consulte opções de PLA, PETG, cores, preços e disponibilidade.', intro:'Explore os materiais e acabamentos SUNLU publicados na loja. Compare as especificações de cada bobine e selecione a cor pretendida.', filter:'sunlu' },
  { path:'/marcas/elegoo', label:'ELEGOO', heading:'Filamentos ELEGOO', description:'Filamentos ELEGOO para impressão 3D na All-Shop. Consulte as referências, cores, preços e disponibilidade.', intro:'Compare os filamentos ELEGOO do catálogo por material e acabamento. Consulte os parâmetros e características indicados na ficha antes de escolher.', filter:'elegoo' },
  { path:'/tv-boxes', label:'TV Boxes', heading:'TV Boxes e dispositivos de streaming', description:'Compare TV Boxes e dispositivos de streaming da All-Shop. Consulte modelos, características, preços e disponibilidade em Portugal.', intro:'Escolha um dispositivo de streaming tendo em conta a resolução, sistema operativo, memória, armazenamento e ligações. Consulte as características de cada equipamento.', filter:'tv' },
];
export const catalogPage = (path: string) => CATALOG_PAGES.find(p => p.path === path.replace(/\/$/, ''));
export function matchesCatalogPage(product: Product, page: CatalogPage) {
  if (product.isPrivate) return false;
  if (page.filter === 'tv') return norm(product.category) === 'tv & streaming' && /\b(tv\s*box|tv\s*stick|streaming)\b/.test(norm(product.name));
  const facets = filamentFacets(product);
  if (!facets) return false;
  if (page.filter === 'filaments') return true;
  if (['PLA','PLA+','PETG'].includes(page.filter)) return facets.material === page.filter;
  if (['eryone','sunlu','elegoo'].includes(page.filter)) return norm(facets.brand) === page.filter;
  const text = norm([product.name, ...Object.entries(product.specs ?? {}).filter(([key]) => /material|acabamento|cor/.test(norm(key))).map(([,value]) => value), ...(product.variants ?? []).map(v=>v.name)].join(' '));
  if (page.filter === 'matte') return /\b(matte|mate)\b/.test(text);
  if (page.filter === 'silk') return /\b(silk|seda)\b/.test(text);
  return /\b(multicolor|multi.color|rainbow|tricolor|bicolor|dual.color|triple.color)\b/.test(text);
}
export const catalogProducts = (products: Product[], page: CatalogPage) => products.filter(p=>matchesCatalogPage(p,page));
export const activeCatalogPages = (products: Product[]) => CATALOG_PAGES.filter(page=>products.some(p=>matchesCatalogPage(p,page)));
export const productCatalogPages = (product: Product) => CATALOG_PAGES.filter(page=>matchesCatalogPage(product,page));
