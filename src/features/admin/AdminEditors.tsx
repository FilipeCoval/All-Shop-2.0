import { fixedFilamentColor } from '../../domain/filamentColor';
import { ArrowLeft, ArrowRight, Barcode, Calculator, Camera, CheckCircle2, CircleDollarSign, ImagePlus, MessageSquare, Plus, Save, Sparkles, Star, Trash2, Truck, Upload, X } from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { getDownloadURL, ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import type { Product, ProductReview, ProductVariant } from '../../types/domain';
import { storage } from '../../../services/firebaseConfig';
import type { InventoryLot, StoreCategory } from './adminTypes';
import { adminMutationsAvailable, confirmInventoryLotReceived, revertInventoryLotReceipt, correctLegacyInventorySale, deleteInventoryLot, deleteProductReview, saveCatalogProduct, saveVariantPublicText, saveInventoryLot } from './adminMutations';
import { SerialScanner } from './SerialScanner';
import { displayUnitCode, normalizeUnitCode, resolveUnitIdForSerial, stableUnitId, unitCodes } from './unitIdentity';
import { normalizeProductAvailabilityMode, type ProductAvailabilityMode } from '../../domain/productAvailability';
import { inventoryLotSoldQuantity, isInventoryLotInTransit, normalizeInventoryReceiptStatus, receiptCorrectionBlock } from '../../domain/inventoryReceipt';
import { catalogContentIssues } from '../../domain/catalogContentHealth';
import { AdvancedToolsDisclosure } from './AdminAdvancedTools';

type EditorProps = { open: boolean; onClose: () => void; onSaved: () => Promise<void> };
const lines = (value: string) => value.split('\n').map((item) => item.trim()).filter(Boolean);
const euro = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const localIsoDate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const NEW_LOT_DRAFT_PREFIX = 'allshop:admin:new-lot-draft:v1';
const emptyLotForm = () => ({ publicProductId: '', variant: '', name: '', supplierName: '', supplierOrderId: '', purchaseDate: '', receiptStatus: 'IN_TRANSIT', expectedArrivalDate: '', quantityBought: '1', grossPurchaseTotal: '', supplierShippingCost: '', customsCost: '', salePrice: '', cashbackValue: '', cashbackStatus: 'NONE', cashbackPlatform: '', cashbackExpectedDate: '', cashbackPaidDate: '' });
type LotFormState = ReturnType<typeof emptyLotForm>;
type NewLotDraft = { version: 1; lotId: string; savedAt: number; form: LotFormState; units: NonNullable<InventoryLot['units']>; nextSerial: string };

const newLotDraftKey = (initialProductId?: number) => `${NEW_LOT_DRAFT_PREFIX}:${initialProductId ?? 'general'}`;
const createDraftLotId = () => `lot-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
const readNewLotDraft = (key: string): NewLotDraft | null => {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NewLotDraft>;
    if (parsed.version !== 1 || !parsed.form || typeof parsed.form !== 'object') return null;
    return {
      version: 1,
      lotId: typeof parsed.lotId === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(parsed.lotId) ? parsed.lotId : createDraftLotId(),
      savedAt: Number(parsed.savedAt) || Date.now(),
      form: { ...emptyLotForm(), ...parsed.form },
      units: Array.isArray(parsed.units) ? parsed.units.filter((unit) => unit && typeof unit === 'object') : [],
      nextSerial: typeof parsed.nextSerial === 'string' ? parsed.nextSerial : '',
    };
  } catch {
    return null;
  }
};
const writeNewLotDraft = (key: string, lotId: string, form: LotFormState, units: NonNullable<InventoryLot['units']>, nextSerial: string) => {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ version: 1, lotId, savedAt: Date.now(), form, units, nextSerial } satisfies NewLotDraft));
  } catch {
    // A entrada continua utilizável mesmo que o browser bloqueie o armazenamento.
  }
};
const clearNewLotDraft = (key: string) => {
  try { window.sessionStorage.removeItem(key); } catch { /* Sem armazenamento, não há rascunho a limpar. */ }
};

const uniqueImages = (images: Array<string | null | undefined>) => Array.from(new Set(images.map((image) => String(image ?? '').trim()).filter(Boolean)));
const dateTimeInputValue = (value?: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return String(value).slice(0, 16);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};
const reviewDateLabel = (value?: string) => {
  const date = new Date(value ?? '');
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('pt-PT') : 'Data indisponível';
};
const preorderVariantKey = (value: unknown) => String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt');
const preorderVariantValues = (product: Product | null) => Object.fromEntries((product?.variants ?? [])
  .filter((variant) => variant.name.trim())
  .map((variant) => {
    const key = preorderVariantKey(variant.name);
    const value = product?.preorder?.variantCapacities?.[key];
    return [variant.name, value == null ? '' : String(value)];
  }));

export function CatalogEditor({ open, product, categories, reviews, onClose, onSaved }: EditorProps & { product: Product | null; categories: StoreCategory[]; reviews: ProductReview[] }) {
  const [form, setForm] = useState({ name: '', category: '', price: '', originalPrice: '', promoEndsAt: '', weight: '', description: '', features: '', badges: '', variantLabel: 'Opção', isPrivate: false, isFreebie: false, availabilityMode: 'AUTO' as ProductAvailabilityMode, maxQuantityPerOrder: '', preorderEnabled: false, preorderCapacity: '', preorderVariantCapacities: {} as Record<string, string>, preorderEstimatedDispatchDate: '', preorderPaymentDeadlineHours: '48', preorderNote: '' });
  const [gallery, setGallery] = useState<string[]>([]);
  const [imageUrl, setImageUrl] = useState('');
  const [variants, setVariants] = useState<Array<{ name: string; displayName: string; price: string; originalPrice: string; image: string; description: string; features: string }>>([]);
  const [specs, setSpecs] = useState<Record<string, string | boolean>>({});
  const [newSpecKey, setNewSpecKey] = useState('');
  const [newSpecValue, setNewSpecValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const productReviews = useMemo(() => product ? reviews.filter((review) => Number(review.productId) === product.id) : [], [product, reviews]);
  const averageRating = productReviews.length ? productReviews.reduce((sum, review) => sum + Number(review.rating ?? 0), 0) / productReviews.length : 0;
  const contentIssues = useMemo(() => catalogContentIssues({
    name: form.name,
    category: form.category,
    description: form.description,
    image: gallery[0],
    images: gallery,
    features: lines(form.features),
    specs,
    variants: variants.map((variant) => ({ name: variant.name, description: variant.description, features: lines(variant.features) })),
  }), [form.category, form.description, form.features, form.name, gallery, specs, variants]);

  useEffect(() => {
    if (!open) return;
    setForm(product ? {
      name: product.name, category: product.category, price: String(product.price), originalPrice: product.originalPrice == null ? '' : String(product.originalPrice), promoEndsAt: dateTimeInputValue(product.promoEndsAt), weight: product.weight == null ? '' : String(product.weight), description: product.description ?? '',
      features: (product.features ?? []).join('\n'), badges: (product.badges ?? []).join('\n'), variantLabel: product.variantLabel ?? 'Opção', isPrivate: Boolean(product.isPrivate), isFreebie: Boolean(product.isFreebie), availabilityMode: normalizeProductAvailabilityMode(product), maxQuantityPerOrder: product.maxQuantityPerOrder == null ? '' : String(product.maxQuantityPerOrder), preorderEnabled: Boolean(product.preorder?.enabled), preorderCapacity: product.preorder?.capacity == null ? '' : String(product.preorder.capacity), preorderVariantCapacities: preorderVariantValues(product), preorderEstimatedDispatchDate: product.preorder?.estimatedDispatchDate ?? '', preorderPaymentDeadlineHours: String(product.preorder?.paymentDeadlineHours ?? 48), preorderNote: product.preorder?.note ?? '',
    } : { name: '', category: categories[0]?.name ?? 'Outros', price: '', originalPrice: '', promoEndsAt: '', weight: '', description: '', features: '', badges: '', variantLabel: 'Opção', isPrivate: false, isFreebie: false, availabilityMode: 'AUTO' as ProductAvailabilityMode, maxQuantityPerOrder: '', preorderEnabled: false, preorderCapacity: '', preorderVariantCapacities: {}, preorderEstimatedDispatchDate: '', preorderPaymentDeadlineHours: '48', preorderNote: '' });
    setGallery(uniqueImages([product?.image, ...(product?.images ?? [])]));
    setImageUrl('');
    setVariants((product?.variants ?? []).map((variant) => ({ name: variant.name, displayName: variant.displayName || '', price: String(variant.price), originalPrice: variant.originalPrice == null ? '' : String(variant.originalPrice), image: variant.image ?? '', description: variant.description ?? '', features: (variant.features ?? []).join('\n') })));
    setSpecs({ ...(product?.specs ?? {}) });
    setNewSpecKey('');
    setNewSpecValue('');
    setUploading(false);
    setUploadProgress(0);
    setDeletingReviewId(null);
    setError(null);
    // As categorias são lidas ao abrir; uma atualização em segundo plano não pode apagar o formulário.
  }, [product, open]);

  const addImageUrl = () => {
    const url = imageUrl.trim();
    if (!/^https?:\/\//i.test(url)) { setError('Cole um endereço de imagem completo, começado por http:// ou https://.'); return; }
    setGallery((current) => uniqueImages([...current, url]));
    setImageUrl('');
    setError(null);
  };

  const makeMainImage = (index: number) => setGallery((current) => {
    const next = [...current];
    const [selected] = next.splice(index, 1);
    return selected ? [selected, ...next] : current;
  });

  const moveImage = (index: number, direction: -1 | 1) => setGallery((current) => {
    const destination = index + direction;
    if (destination < 0 || destination >= current.length) return current;
    const next = [...current];
    [next[index], next[destination]] = [next[destination], next[index]];
    return next;
  });

  const uploadImages = async (files: FileList | null, variantIndex?: number) => {
    if (!files?.length) return;
    const selected = Array.from(files);
    const invalid = selected.find((file) => !file.type.startsWith('image/') || file.size > 12 * 1024 * 1024);
    if (invalid) { setError('Escolha apenas imagens até 12 MB cada.'); return; }
    setUploading(true); setUploadProgress(0); setError(null);
    const progress = selected.map(() => 0);
    try {
      const urls = await Promise.all(selected.map((file, fileIndex) => new Promise<string>((resolve, reject) => {
        const safeName = file.name.replace(/[^A-Za-z0-9._-]+/g, '-').slice(-120) || 'imagem';
        const key = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${fileIndex}`;
        const task = uploadBytesResumable(storageRef(storage, `products_public/${key}-${safeName}`), file, { contentType: file.type });
        task.on('state_changed', (snapshot) => {
          progress[fileIndex] = snapshot.totalBytes ? snapshot.bytesTransferred / snapshot.totalBytes : 0;
          setUploadProgress(Math.round((progress.reduce((sum, value) => sum + value, 0) / progress.length) * 100));
        }, reject, async () => resolve(await getDownloadURL(task.snapshot.ref)));
      })));
      setGallery((current) => uniqueImages([...current, ...urls]));
      if (variantIndex != null && urls[0]) {
        setVariants((current) => current.map((variant, index) => index === variantIndex ? { ...variant, image: urls[0] } : variant));
      }
    } catch (cause) {
      setError(cause instanceof Error ? `Não foi possível carregar a imagem: ${cause.message}` : 'Não foi possível carregar a imagem.');
    } finally {
      setUploading(false); setUploadProgress(0);
    }
  };

  const addSpec = () => {
    const key = newSpecKey.trim();
    const value = newSpecValue.trim();
    if (!key || !value) { setError('Indique o nome e o valor da especificação.'); return; }
    const existingKey = Object.keys(specs).find((item) => item.toLocaleLowerCase('pt') === key.toLocaleLowerCase('pt'));
    setSpecs((current) => ({ ...current, [existingKey ?? key]: value }));
    setNewSpecKey(''); setNewSpecValue(''); setError(null);
  };

  const removeReview = async (review: ProductReview) => {
    if (!product || !window.confirm(`Apagar a avaliação de ${review.userName || 'este cliente'}?`)) return;
    setDeletingReviewId(review.id); setError(null);
    try {
      await deleteProductReview(review.id, product.id);
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível apagar a avaliação.');
    } finally {
      setDeletingReviewId(null);
    }
  };

  const saveOptionText = async (index: number) => {
    if (!product) return;
    setBusy(true); setError(null);
    try {
      const variant = variants[index];
      await saveVariantPublicText(product.id, variant.name, variant.displayName, variant.description, lines(variant.features));
      await onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'N\u00e3o foi poss\u00edvel guardar o nome apresentado.'); }
    finally { setBusy(false); }
  };

  const preorderVariants = variants.filter((variant) => variant.name.trim());
  const hasPreorderVariants = preorderVariants.length > 0;
  const preorderVariantCapacities = Object.fromEntries(preorderVariants.map((variant) => [variant.name, form.preorderVariantCapacities[variant.name] ?? '']));
  const preorderVariantCapacityTotal = Object.values(preorderVariantCapacities).reduce((total, value) => total + Math.max(0, Math.floor(Number(value) || 0)), 0);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(null);
    try {
      const images = uniqueImages(gallery);
      await saveCatalogProduct({ ...form, id: product?.id, image: images[0] ?? '', images, price: Number(form.price), originalPrice: form.originalPrice, promoEndsAt: form.promoEndsAt || null, weight: form.weight === '' ? null : Number(form.weight), specs, maxQuantityPerOrder: form.maxQuantityPerOrder, preorder: { enabled: form.preorderEnabled, capacity: hasPreorderVariants ? preorderVariantCapacityTotal : form.preorderCapacity, ...(hasPreorderVariants ? { variantCapacities: preorderVariantCapacities } : {}), estimatedDispatchDate: form.preorderEstimatedDispatchDate, paymentDeadlineHours: form.preorderPaymentDeadlineHours, note: form.preorderNote }, features: lines(form.features), badges: lines(form.badges), variants: variants.map((variant) => ({ ...variant, image: variant.image.trim(), price: Number(variant.price), originalPrice: variant.originalPrice, features: lines(variant.features) })) });
      await onSaved(); onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível guardar.'); }
    finally { setBusy(false); }
  };

  return <EditorFrame open={open} title={product ? 'Editar produto' : 'Novo produto'} subtitle="Catálogo" className="product-editor" onClose={onClose}>
    <form className="editor-form" onSubmit={submit}>
      <p className="editor-lead">Toda a informação visível na loja é editada aqui. O stock continua a ser calculado automaticamente pelos lotes.</p>
      <aside className={`catalog-health-panel ${contentIssues.length ? 'has-issues' : 'is-complete'}`}><div><Sparkles /><span><strong>{contentIssues.length ? 'Ficha a melhorar' : 'Ficha completa'}</strong><small>{contentIssues.length ? `${contentIssues.length} ponto${contentIssues.length === 1 ? '' : 's'} antes de a ficha ficar completa` : 'Descrição, imagens e informação essenciais estão preenchidas.'}</small></span></div>{contentIssues.length > 0 && <ul>{contentIssues.map((issue) => <li key={issue.code}>{issue.label}</li>)}</ul>}</aside>
      <section className="editor-section"><header><span>1</span><div><strong>Informação principal</strong><small>Nome, categoria e apresentação geral que todos os clientes veem.</small></div></header><div className="form-grid"><Field label="Nome do produto"><input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></Field><Field label="Categoria"><select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{categories.map((category) => <option key={category.id}>{category.name}</option>)}<option>Outros</option></select></Field></div><Field label="Descrição geral do produto"><textarea rows={6} placeholder="Apresente o produto, para que serve e as vantagens comuns a todas as versões." value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field><p className="editor-info"><strong>Esta descrição aparece sempre em “Sobre este produto”.</strong><br />Se existirem opções, não coloque aqui memória, cor ou tamanho de uma única versão; esses dados ficam na respetiva opção.</p></section>

      <section className="editor-section product-gallery"><header><span>2</span><div><strong>Fotografias do produto</strong><small>A primeira foto é a principal. Pode carregar várias de uma vez e mudar a ordem.</small></div><b>{gallery.length} foto{gallery.length === 1 ? '' : 's'}</b></header>
        <div className="gallery-add-row"><label className="image-upload-button"><Upload /> {uploading ? `A carregar ${uploadProgress}%` : 'Carregar fotografias'}<input type="file" accept="image/*" multiple disabled={uploading} onChange={(event) => { void uploadImages(event.target.files); event.currentTarget.value = ''; }} /></label><div><input type="url" placeholder="Ou cole o endereço de uma imagem" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addImageUrl(); } }} /><button type="button" onClick={addImageUrl} disabled={!imageUrl.trim()}><Plus /> Adicionar</button></div></div>
        {gallery.length ? <div className="product-gallery-grid">{gallery.map((image, index) => <article key={`${image}-${index}`} className={index === 0 ? 'main' : ''}><div><img src={image} alt={`${form.name || 'Produto'} ${index + 1}`} />{index === 0 && <strong>Principal</strong>}</div><footer><button type="button" onClick={() => moveImage(index, -1)} disabled={index === 0} title="Mover para a esquerda"><ArrowLeft /></button>{index !== 0 && <button type="button" className="make-main" onClick={() => makeMainImage(index)}>Usar como principal</button>}<button type="button" onClick={() => moveImage(index, 1)} disabled={index === gallery.length - 1} title="Mover para a direita"><ArrowRight /></button><button type="button" className="remove-image" onClick={() => setGallery((current) => current.filter((_, imageIndex) => imageIndex !== index))} title="Remover fotografia"><Trash2 /></button></footer></article>)}</div> : <div className="gallery-empty"><ImagePlus /><strong>Ainda não há fotografias</strong><span>Carregue imagens do computador ou cole um endereço.</span></div>}
        <p className="editor-info"><strong>Na loja:</strong> a foto principal aparece nos cartões e a galeria completa aparece na página do produto.</p>
      </section>

      <section className="editor-section"><header><span>3</span><div><strong>Preço e venda</strong><small>Preço, promoção, limite e dados usados na preparação da encomenda.</small></div></header><div className="form-grid"><Field label="Preço atual"><input type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} required /></Field><Field label="Preço anterior (opcional)"><input type="number" min="0" step="0.01" value={form.originalPrice} onChange={(event) => setForm({ ...form, originalPrice: event.target.value })} /></Field></div><div className="form-grid"><Field label="Fim da promoção (opcional)"><input type="datetime-local" value={form.promoEndsAt} onChange={(event) => setForm({ ...form, promoEndsAt: event.target.value })} /></Field><Field label="Peso por unidade em kg"><input type="number" min="0" step="0.001" placeholder="Ex.: 0,350" value={form.weight} onChange={(event) => setForm({ ...form, weight: event.target.value })} /></Field></div><Field label="Máximo por encomenda"><input type="number" min="1" value={form.maxQuantityPerOrder} onChange={(event) => setForm({ ...form, maxQuantityPerOrder: event.target.value })} /></Field><p className="editor-info">A data permite terminar automaticamente a promoção. O peso é usado para preparar os volumes da encomenda. O custo e cashback continuam a pertencer à Entrada de stock.</p></section>

      <section className="editor-section"><header><span>4</span><div><strong>Pré-reserva</strong><small>Venda futura com sinal de 50%, sem alterar o stock físico.</small></div></header><label className="editor-toggle"><input type="checkbox" checked={form.preorderEnabled} onChange={(event) => setForm({ ...form, preorderEnabled: event.target.checked })} /><span><strong>Aceitar pré-reservas deste produto</strong><small>O cliente garante o preço ao pagar um sinal de 50%. A encomenda só poderá ser expedida depois de o artigo chegar e o saldo ser registado.</small></span></label>{form.preorderEnabled && <>{hasPreorderVariants ? <div className="preorder-variant-capacities"><div><strong>Vagas por versão</strong><small>Distribua as unidades por cada opção para nunca vender mais de uma versão do que encomendou.</small></div>{preorderVariants.map((variant) => <label key={variant.name}><span>{variant.name}</span><input type="number" min="0" step="1" required value={form.preorderVariantCapacities[variant.name] ?? ''} onChange={(event) => setForm({ ...form, preorderVariantCapacities: { ...form.preorderVariantCapacities, [variant.name]: event.target.value } })} /><small>vaga{Number(form.preorderVariantCapacities[variant.name] ?? 0) === 1 ? '' : 's'}</small></label>)}<p>Total desta previsão: <strong>{preorderVariantCapacityTotal}</strong> vaga{preorderVariantCapacityTotal === 1 ? '' : 's'}.</p></div> : <Field label="Vagas desta previsão"><input type="number" min="1" step="1" required value={form.preorderCapacity} onChange={(event) => setForm({ ...form, preorderCapacity: event.target.value })} /></Field>}<div className="form-grid"><Field label="Previsão de expedição"><input type="date" required value={form.preorderEstimatedDispatchDate} onChange={(event) => setForm({ ...form, preorderEstimatedDispatchDate: event.target.value })} /></Field><Field label="Prazo para pagar o sinal (horas)"><input type="number" min="2" max="72" step="1" value={form.preorderPaymentDeadlineHours} onChange={(event) => setForm({ ...form, preorderPaymentDeadlineHours: event.target.value })} /></Field></div><Field label="Informação complementar (opcional)"><input maxLength={500} placeholder="Ex.: encomenda já confirmada ao fornecedor" value={form.preorderNote} onChange={(event) => setForm({ ...form, preorderNote: event.target.value })} /></Field><p className="editor-info"><strong>Importante:</strong> as vagas são separadas do inventário. Com versões, cada cliente só consegue pré-reservar a versão que ainda tenha vagas. O sinal não é receita nem lucro até a encomenda ser entregue ou cancelada.</p></>}</section>

      <section className="editor-section"><header><span>5</span><div><strong>Opções do produto</strong><small>Ex.: memória, tamanho ou cor. Cada opção pode ter preço, promoção, explicação e fotografia próprios.</small></div></header><Field label="Nome apresentado acima das opções"><input placeholder="Ex.: Memória e armazenamento" value={form.variantLabel} onChange={(event) => setForm({ ...form, variantLabel: event.target.value })} /></Field><p className="editor-info"><strong>Para evitar enganos:</strong> o campo “Nome apresentado” permite corrigir a designação pública mesmo com stock, preservando a referência dos lotes. Use um nome geral no produto e escreva a versão completa em cada opção, por exemplo “4 GB RAM + 32 GB” e “2 GB RAM + 16 GB”.</p><div className="variant-editor"><header><div><strong>Variantes</strong><small>{variants.length ? `${variants.length} opções configuradas` : 'Sem opções — o produto terá um único preço'}</small></div><button type="button" onClick={() => setVariants([...variants, { name: '', displayName: '', price: form.price, originalPrice: '', image: '', description: '', features: '' }])}><Plus /> Adicionar opção</button></header>{variants.map((variant, index) => <article className="variant-card" key={index}><div className="variant-row"><input aria-label={`Nome da opção ${index + 1}`} placeholder="Nome (ex.: 2 GB RAM + 16 GB)" value={variant.name} onChange={(event) => setVariants(variants.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} /><input aria-label={`Nome apresentado da opção ${index + 1}`} placeholder="Nome apresentado (opcional)" value={variant.displayName} onChange={(event) => setVariants(variants.map((item, itemIndex) => itemIndex === index ? { ...item, displayName: event.target.value } : item))} /><input aria-label={`Preço da opção ${index + 1}`} placeholder="Preço atual" type="number" min="0" step="0.01" value={variant.price} onChange={(event) => setVariants(variants.map((item, itemIndex) => itemIndex === index ? { ...item, price: event.target.value } : item))} /><input aria-label={`Preço anterior da opção ${index + 1}`} placeholder="Preço anterior" type="number" min="0" step="0.01" value={variant.originalPrice} onChange={(event) => setVariants(variants.map((item, itemIndex) => itemIndex === index ? { ...item, originalPrice: event.target.value } : item))} /><button type="button" aria-label={`Remover opção ${index + 1}`} onClick={() => setVariants(variants.filter((_, itemIndex) => itemIndex !== index))}><Trash2 /></button></div>{product && <button type="button" className="mini-upload-button" disabled={busy} onClick={() => void saveOptionText(index)}>Guardar nome e texto da opção {index + 1}</button>}<textarea className="variant-description" rows={2} maxLength={500} aria-label={`Descrição da opção ${index + 1}`} placeholder="Descrição desta versão (ex.: opção económica para streaming e aplicações essenciais)" value={variant.description} onChange={(event) => setVariants(variants.map((item, itemIndex) => itemIndex === index ? { ...item, description: event.target.value } : item))} /><textarea className="variant-description" rows={3} aria-label={`Destaques da opção ${index + 1}`} placeholder={'Destaques específicos, um por linha\nEx.: 2 GB de RAM\n16 GB de armazenamento'} value={variant.features} onChange={(event) => setVariants(variants.map((item, itemIndex) => itemIndex === index ? { ...item, features: event.target.value } : item))} /><div className="variant-image-row">{variant.image ? <img src={variant.image} alt={`Opção ${variant.name || index + 1}`} /> : <span><ImagePlus /></span>}<input type="url" aria-label={`Imagem da opção ${index + 1}`} placeholder="Imagem específica desta opção (opcional)" value={variant.image} onChange={(event) => setVariants(variants.map((item, itemIndex) => itemIndex === index ? { ...item, image: event.target.value } : item))} /><label className="mini-upload-button"><Upload /> Carregar<input type="file" accept="image/*" disabled={uploading} onChange={(event) => { void uploadImages(event.target.files, index); event.currentTarget.value = ''; }} /></label></div></article>)}</div></section>

      <section className="editor-section"><header><span>6</span><div><strong>Destaques e especificações</strong><small>Informação usada na página do produto e na comparação entre artigos.</small></div></header><div className="form-grid"><Field label="Características (uma por linha)"><textarea rows={4} value={form.features} onChange={(event) => setForm({ ...form, features: event.target.value })} /></Field><Field label="Etiquetas (uma por linha)"><textarea rows={4} value={form.badges} onChange={(event) => setForm({ ...form, badges: event.target.value })} /></Field></div><div className="spec-editor"><header><div><strong>Especificações técnicas</strong><small>{Object.keys(specs).length ? `${Object.keys(specs).length} propriedade(s) configurada(s)` : 'Ex.: Marca, Modelo, Capacidade, Ligações'}</small></div></header>{Object.entries(specs).length > 0 && <div className="spec-list">{Object.entries(specs).map(([key, value]) => <article key={key}><strong>{key}</strong><span>{String(value)}</span><button type="button" aria-label={`Remover ${key}`} onClick={() => setSpecs((current) => Object.fromEntries(Object.entries(current).filter(([itemKey]) => itemKey !== key)))}><Trash2 /></button></article>)}</div>}<div className="spec-add-row"><input aria-label="Nome da especificação" placeholder="Propriedade (ex.: Memória)" value={newSpecKey} onChange={(event) => setNewSpecKey(event.target.value)} /><input aria-label="Valor da especificação" placeholder="Valor (ex.: 4 GB)" value={newSpecValue} onChange={(event) => setNewSpecValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addSpec(); } }} /><button type="button" onClick={addSpec}><Plus /> Adicionar</button></div></div></section>

      <section className="editor-section"><header><span>7</span><div><strong>Publicação</strong><small>Estado e visibilidade apresentados na loja.</small></div></header><div className="form-grid"><Field label="Estado apresentado na loja"><select value={form.availabilityMode} onChange={(event) => setForm({ ...form, availabilityMode: event.target.value as ProductAvailabilityMode })}><option value="AUTO">Automático (recomendado)</option><option value="AVAILABLE">Disponível</option><option value="COMING_SOON">Em breve</option><option value="OUT_OF_STOCK">Esgotado</option></select></Field><div className="editor-info"><strong>O stock físico não é alterado.</strong><br />“Em breve” e “Esgotado” impedem compras. “Disponível” nunca permite vender sem unidades reais.</div></div><div className="check-row"><label><input type="checkbox" checked={form.isFreebie} onChange={(event) => setForm({ ...form, isFreebie: event.target.checked })} /> Disponível como oferta para clientes elegíveis</label><label><input type="checkbox" checked={form.isPrivate} onChange={(event) => setForm({ ...form, isPrivate: event.target.checked })} /> Manter privado</label></div></section>
      {product && <section className="editor-section product-reviews"><header><span>8</span><div><strong>Avaliações de clientes</strong><small>Consulte as opiniões publicadas neste produto e remova apenas conteúdo impróprio.</small></div><b>{productReviews.length} avaliação{productReviews.length === 1 ? '' : 'ões'}</b></header>
        {productReviews.length > 0 ? <><div className="review-summary"><span><Star /><strong>{averageRating.toFixed(1)}</strong><small>média de 5</small></span><p>As avaliações aparecem automaticamente na página do produto. Apagar uma avaliação não altera os AllPoints já atribuídos ao cliente.</p></div><div className="admin-review-list">{productReviews.map((review) => <article key={review.id}><header><div><span className="review-stars" aria-label={`${review.rating} de 5 estrelas`}>{[1, 2, 3, 4, 5].map((star) => <Star key={star} className={star <= Number(review.rating) ? 'filled' : ''} />)}</span><strong>{review.userName || 'Cliente'}</strong><small>{reviewDateLabel(review.date)}</small></div><button type="button" disabled={deletingReviewId === review.id} onClick={() => void removeReview(review)}><Trash2 /> {deletingReviewId === review.id ? 'A apagar…' : 'Apagar'}</button></header><p>{review.comment || 'Sem comentário escrito.'}</p>{Boolean(review.images?.length) && <div className="review-images">{review.images?.map((image, index) => <a key={`${image}-${index}`} href={image} target="_blank" rel="noreferrer"><img src={image} alt={`Fotografia da avaliação ${index + 1}`} /></a>)}</div>}</article>)}</div></> : <div className="reviews-empty"><MessageSquare /><strong>Ainda não existem avaliações</strong><span>Quando um cliente avaliar este produto, a opinião aparecerá aqui.</span></div>}
      </section>}
      {!adminMutationsAvailable && <p className="safe-action-note">O formulário já está pronto. Guardar será ativado no endereço Vercel de testes.</p>}{error && <p className="form-error">{error}</p>}
      <div className="editor-footer"><button type="button" className="secondary-button" onClick={onClose}>Cancelar</button><button className="save-button" disabled={!adminMutationsAvailable || busy || uploading}><Save /> {busy ? 'A guardar…' : uploading ? 'A carregar fotos…' : 'Guardar produto'}</button></div>
    </form>
  </EditorFrame>;
}

export function LotEditor({ open, lot, initialProductId, products, onClose, onSaved }: EditorProps & { lot: InventoryLot | null; initialProductId?: number; products: Product[] }) {
  const [form, setForm] = useState<LotFormState>(emptyLotForm);
  const [units, setUnits] = useState<NonNullable<InventoryLot['units']>>([]);
  const [nextSerial, setNextSerial] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [legacyCorrectionQuantity, setLegacyCorrectionQuantity] = useState('');
  const [legacyCorrectionReason, setLegacyCorrectionReason] = useState('');
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const serialInputRef = useRef<HTMLInputElement>(null);
  const skipNextDraftWrite = useRef(true);
  const draftLotIdRef = useRef(createDraftLotId());
  const draftKey = newLotDraftKey(initialProductId);
  const product = useMemo(() => products.find((item) => item.id === Number(form.publicProductId)), [products, form.publicProductId]);
  const catalogSalePrice = useMemo(() => {
    const selectedVariant = product?.variants?.find((variant) => normalizeUnitCode(variant.name) === normalizeUnitCode(form.variant));
    return Math.max(0, Number(selectedVariant?.price ?? product?.price ?? 0));
  }, [form.variant, product]);
  const legacyVariantNeedsClassification = Boolean(lot && !normalizeUnitCode(lot.variant) && product?.variants?.length);
  const salesRecorded = useMemo(() => lot ? inventoryLotSoldQuantity(lot) : 0, [lot]);
  const salesWithoutUnitReference = useMemo(() => lot ? Math.max(0, salesRecorded - (lot.units ?? []).filter((unit) => unit.status === 'SOLD' || Boolean(unit.soldToOrder)).length) : 0, [lot, salesRecorded]);
  const variantLocked = Boolean(lot && !legacyVariantNeedsClassification && (salesRecorded > 0 || (lot.units ?? []).some((unit) => unit.status && !['AVAILABLE', 'IN_TRANSIT'].includes(unit.status))));
  const lotInTransit = Boolean(lot && isInventoryLotInTransit(lot));
  const receiptBlock = lot ? receiptCorrectionBlock(lot) : null;
  const calculation = useMemo(() => {
    const quantity = Math.max(1, Number(form.quantityBought) || 1);
    const paid = Math.max(0, Number(form.grossPurchaseTotal) || 0);
    const extras = Math.max(0, Number(form.supplierShippingCost) || 0) + Math.max(0, Number(form.customsCost) || 0);
    const cashback = ['PENDING', 'RECEIVED'].includes(form.cashbackStatus) ? Math.min(paid + extras, Math.max(0, Number(form.cashbackValue) || 0)) : 0;
    const grossUnitCost = (paid + extras) / quantity;
    const netUnitCost = Math.max(0, (paid + extras - cashback) / quantity);
    // O preço da loja tem uma única fonte de verdade: o produto/variante no catálogo.
    // O lote guarda apenas uma fotografia desse valor para relatórios históricos.
    const salePrice = catalogSalePrice;
    const shippingPerSale = salePrice <= 0 ? 0 : salePrice >= 50 ? 5.4 : 0.41;
    const predictedProfit = salePrice - netUnitCost - shippingPerSale;
    return { quantity, paid, extras, cashback, grossUnitCost, netUnitCost, salePrice, shippingPerSale, predictedProfit, margin: salePrice ? (predictedProfit / salePrice) * 100 : 0, complete: form.grossPurchaseTotal !== '' };
  }, [catalogSalePrice, form]);

  useEffect(() => {
    if (!open) return;
    skipNextDraftWrite.current = true;
    if (!lot) {
      const draft = readNewLotDraft(draftKey);
      const draftProductId = Number(draft?.form.publicProductId);
      const draftProduct = products.find((item) => item.id === draftProductId);
      const matchesRequestedProduct = !initialProductId || draftProductId === initialProductId;
      if (draft && draftProduct && matchesRequestedProduct) {
        draftLotIdRef.current = draft.lotId;
        const restoredForm = { ...draft.form };
        if (restoredForm.variant && draftProduct.variants?.length && !draftProduct.variants.some((variant) => normalizeUnitCode(variant.name) === normalizeUnitCode(restoredForm.variant))) {
          restoredForm.variant = '';
        }
        setForm(restoredForm);
        setUnits(draft.units.map((unit) => ({ ...unit })));
        setNextSerial(draft.nextSerial);
        setDraftRestored(true);
        setScannerOpen(false);
        setError(null);
        return;
      }
      if (draft) clearNewLotDraft(draftKey);
      draftLotIdRef.current = createDraftLotId();
    }
    const productId = lot?.publicProductId ?? initialProductId ?? products[0]?.id;
    const selected = products.find((item) => item.id === productId);
    const quantity = Math.max(1, Number(lot?.quantityBought ?? 1));
    const extras = Number(lot?.supplierShippingCost ?? 0) + Number(lot?.customsCost ?? 0);
    const total = lot?.grossPurchaseTotal ?? Math.max(0, Number(lot?.purchasePrice ?? 0) * quantity - extras);
    setForm({ publicProductId: productId ? String(productId) : '', variant: lot?.variant ?? '', name: lot?.name ?? selected?.name ?? '', supplierName: lot?.supplierName ?? '', supplierOrderId: lot?.supplierOrderId ?? '', purchaseDate: lot?.purchaseDate?.slice(0, 10) ?? new Date().toISOString().slice(0, 10), receiptStatus: normalizeInventoryReceiptStatus(lot ?? { receiptStatus: 'IN_TRANSIT' }), expectedArrivalDate: lot?.expectedArrivalDate?.slice(0, 10) ?? '', quantityBought: String(lot?.quantityBought ?? 1), grossPurchaseTotal: total ? String(total) : '', supplierShippingCost: lot?.supplierShippingCost ? String(lot.supplierShippingCost) : '', customsCost: lot?.customsCost ? String(lot.customsCost) : '', salePrice: lot?.salePrice == null ? String(selected?.price ?? '') : String(lot.salePrice), cashbackValue: lot?.cashbackValue ? String(lot.cashbackValue) : '', cashbackStatus: lot?.cashbackStatus ?? 'NONE', cashbackPlatform: lot?.cashbackPlatform ?? '', cashbackExpectedDate: lot?.cashbackExpectedDate?.slice(0, 10) ?? '', cashbackPaidDate: lot?.cashbackPaidDate?.slice(0, 10) ?? '' });
    setUnits((lot?.units ?? []).map((unit) => ({ ...unit })));
    setNextSerial(''); setDraftRestored(false); setScannerOpen(false); setLegacyCorrectionQuantity(''); setLegacyCorrectionReason(''); setError(null); setReceiptError(null);
    // A lista de produtos é lida ao abrir; refreshes automáticos não podem reiniciar um lote em curso.
  }, [lot, initialProductId, open]);

  useEffect(() => {
    if (!open || lot) return;
    if (skipNextDraftWrite.current) {
      skipNextDraftWrite.current = false;
      return;
    }
    writeNewLotDraft(draftKey, draftLotIdRef.current, form, units, nextSerial);
  }, [draftKey, form, lot, nextSerial, open, units]);

  const closePreservingDraft = () => {
    if (!lot) writeNewLotDraft(draftKey, draftLotIdRef.current, form, units, nextSerial);
    onClose();
  };

  const quantityForUnits = Math.max(0, Number(form.quantityBought) || 0);
  const cashbackMaximum = Math.max(0, Number(form.grossPurchaseTotal) || 0)
    + Math.max(0, Number(form.supplierShippingCost) || 0)
    + Math.max(0, Number(form.customsCost) || 0);
  const today = localIsoDate();
  const editableUnitStatus = form.receiptStatus === 'IN_TRANSIT' ? 'IN_TRANSIT' : 'AVAILABLE';
  const visibleUnits = Array.from({ length: Math.max(quantityForUnits, units.length) }, (_, index) => units[index] ?? { id: '', status: editableUnitStatus });
  const registeredUnits = visibleUnits.slice(0, quantityForUnits).filter((unit) => displayUnitCode(unit)).length;
  const identifiedUnitCount = units.filter((unit) => displayUnitCode(unit)).length;
  const hasProtectedUnitWithoutCode = units.some((unit) => !displayUnitCode(unit) && unit.status && !['AVAILABLE', 'IN_TRANSIT'].includes(unit.status));
  const canReduceToIdentifiedUnits = Boolean(lot
    && quantityForUnits > identifiedUnitCount
    && identifiedUnitCount >= salesRecorded
    && !hasProtectedUnitWithoutCode);
  const setUnitSerial = (index: number, value: string) => setUnits((previous) => {
    const next = [...previous];
    while (next.length <= index) next.push({ id: '', status: editableUnitStatus });
    const current = next[index];
    const serialNumber = normalizeUnitCode(value);
    next[index] = {
      ...current,
      id: resolveUnitIdForSerial(current, serialNumber, !lot),
      serialNumber,
      status: current.status || editableUnitStatus,
    };
    return next;
  });
  const removeUnitSerial = (index: number) => setUnits((previous) => {
    const current = previous[index];
    if (!current || (current.status && !['AVAILABLE', 'IN_TRANSIT'].includes(current.status))) return previous;
    const next = [...previous];
    next[index] = { id: '', status: editableUnitStatus };
    return next;
  });
  const addSerial = (value: string) => {
    const serial = normalizeUnitCode(value);
    setError(null);
    if (!serial) return;
    if (visibleUnits.some((unit) => unitCodes(unit).includes(serial))) { setError(`O S/N ${serial} já foi registado neste lote.`); return; }
    const emptyIndex = visibleUnits.slice(0, quantityForUnits).findIndex((unit) => !displayUnitCode(unit));
    if (emptyIndex < 0) { setError('Todas as unidades deste lote já têm S/N.'); return; }
    setUnitSerial(emptyIndex, serial); setNextSerial('');
    window.setTimeout(() => serialInputRef.current?.focus(), 0);
  };
  const addNextSerial = () => addSerial(nextSerial);
  const generateInternalSerials = () => setUnits((previous) => Array.from({ length: quantityForUnits }, (_, index) => {
    const current = previous[index];
    if (current && displayUnitCode(current)) return current;
    const random = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
    const internalLabel = `INT-${random}`;
    return { id: internalLabel, internalLabel, status: editableUnitStatus, addedAt: new Date().toISOString() };
  }));
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(null);
    if (product?.variants?.length && !normalizeUnitCode(form.variant)) { setError('Escolha a versão exata deste lote.'); return; }
    if (legacyVariantNeedsClassification && !window.confirm(`Classificar definitivamente este lote como “${form.variant}”? Os S/N, vendas, quantidades e histórico serão preservados. Depois desta classificação, a versão fica protegida.`)) return;
    const lockedOutsideQuantity = units.slice(quantityForUnits).some((unit) => unit.status && !['AVAILABLE', 'IN_TRANSIT'].includes(unit.status));
    if (lockedOutsideQuantity) { setError('A quantidade não pode ser inferior ao número de unidades já reservadas ou vendidas.'); return; }
    const unitsToSave = units.slice(0, quantityForUnits).filter((unit) => displayUnitCode(unit)).map((unit) => {
      const serialNumber = unit.serialNumber ? normalizeUnitCode(unit.serialNumber) : undefined;
      return {
        ...unit,
        id: resolveUnitIdForSerial(unit, serialNumber || displayUnitCode(unit), !lot) || normalizeUnitCode(displayUnitCode(unit)),
        serialNumber,
        internalLabel: unit.internalLabel ? normalizeUnitCode(unit.internalLabel) : undefined,
        barcode: unit.barcode ? normalizeUnitCode(unit.barcode) : undefined,
        status: unit.status && !['AVAILABLE', 'IN_TRANSIT'].includes(unit.status) ? unit.status : editableUnitStatus,
        addedAt: unit.addedAt || new Date().toISOString(),
      };
    });
    const ownerByCode = new Map<string, number>();
    for (let index = 0; index < unitsToSave.length; index += 1) {
      for (const code of unitCodes(unitsToSave[index])) {
        const owner = ownerByCode.get(code);
        if (owner !== undefined && owner !== index) { setError(`O código ${code} está repetido neste lote.`); return; }
        ownerByCode.set(code, index);
      }
    }
    setBusy(true);
    try { await saveInventoryLot({ ...form, publicProductId: Number(form.publicProductId), quantityBought: Number(form.quantityBought), grossPurchaseTotal: calculation.paid, supplierShippingCost: Number(form.supplierShippingCost), customsCost: Number(form.customsCost), purchasePrice: calculation.grossUnitCost, salePrice: catalogSalePrice, cashbackValue: Number(form.cashbackValue), units: unitsToSave }, lot?.id || draftLotIdRef.current); if (!lot) clearNewLotDraft(draftKey); await onSaved(); onClose(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível guardar o lote.'); } finally { setBusy(false); }
  };
  const remove = async () => { if (!lot?.id || !lot.publicProductId || !window.confirm('Apagar este lote e recalcular o stock da loja?')) return; setBusy(true); try { await deleteInventoryLot(lot.publicProductId, lot.id); await onSaved(); onClose(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível apagar o lote.'); } finally { setBusy(false); } };
  const confirmReceived = async () => {
    if (!lot?.id || !lot.publicProductId || !window.confirm(`Confirmar que recebeu ${lot.quantityBought} unidade(s) de “${lot.name}”? Depois desta confirmação entram no stock disponível.`)) return;
    setBusy(true); setError(null);
    try { await confirmInventoryLotReceived(lot.id, lot.publicProductId); await onSaved(); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível confirmar a receção do lote.'); }
    finally { setBusy(false); }
  };
  const revertReceipt = async () => {
    if (!lot?.id || !lot.publicProductId || receiptBlock ||
      !window.confirm(`Anular a receção do lote de ${lot.quantityBought} unidade(s) de “${lot.name}”? O lote volta a “A caminho” e as unidades deixam de estar disponíveis para venda. Custos, S/N e histórico mantêm-se. Outras alterações deste formulário não serão guardadas.`)) return;
    const reason = window.prompt('Motivo da correção (fica no Histórico):', 'Receção confirmada por engano.')?.trim();
    if (!reason) return;
    if (reason.length < 8) { setReceiptError('Indique um motivo com pelo menos 8 caracteres.'); return; }
    setBusy(true); setReceiptError(null); setError(null);
    try { await revertInventoryLotReceipt(lot.id, lot.publicProductId, reason); await onSaved(); onClose(); }
    catch (cause) { setReceiptError(cause instanceof Error ? cause.message : 'Não foi possível anular a receção do lote.'); }
    finally { setBusy(false); }
  };
  const useIdentifiedUnitsOnly = () => {
    if (!canReduceToIdentifiedUnits) return;
    setForm((current) => ({ ...current, quantityBought: String(identifiedUnitCount) }));
    setUnits((current) => current.filter((unit) => displayUnitCode(unit)));
    setError(null);
  };
  const correctLegacySale = async () => {
    if (!lot?.id || !lot.publicProductId) return;
    const quantity = Number(legacyCorrectionQuantity);
    const reason = legacyCorrectionReason.trim();
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > salesWithoutUnitReference) { setError(`Indique entre 1 e ${salesWithoutUnitReference} unidade(s) a repor.`); return; }
    if (reason.length < 8) { setError('Explique o motivo da correção para o Histórico.'); return; }
    if (!window.confirm(`Repor ${quantity} unidade(s) deste lote no stock? Esta correção ficará registada no Histórico e não pode ser usada para alterar vendas associadas a encomendas.`)) return;
    setBusy(true); setError(null);
    try { await correctLegacyInventorySale(lot.publicProductId, lot.id, quantity, reason); await onSaved(); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível corrigir esta venda histórica.'); }
    finally { setBusy(false); }
  };

  return <EditorFrame open={open} title={lot ? 'Editar lote' : 'Entrada de stock'} subtitle="Produtos e stock" onClose={closePreservingDraft}><form className="editor-form" onSubmit={submit}>
    <p className="editor-lead">Registe a compra logo que a fizer. Um lote “A caminho” guarda custos, cashback e quantidades, mas só entra no stock vendável depois de confirmar a receção.</p>
    {!lot && <p className="editor-info">{draftRestored ? 'Rascunho recuperado. Pode continuar exatamente onde ficou.' : 'Este lote fica guardado como rascunho neste separador até ser concluído.'}</p>}
    <section className="editor-section"><header><span>1</span><div><strong>Produto e opção</strong><small>Associe o lote ao artigo exato que será vendido.</small></div></header>
      <Field label="Produto do catálogo"><select value={form.publicProductId} disabled={Boolean(lot)} onChange={(event) => { const selected = products.find((item) => item.id === Number(event.target.value)); setForm({ ...form, publicProductId: event.target.value, name: selected?.name ?? form.name, variant: '' }); }} required>{products.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></Field>
      {lot && <p className="editor-info">O produto deste lote fica protegido para evitar stock duplicado. Se escolheu o produto errado, crie um novo lote.</p>}
      <Field label="Opção / variante"><select value={form.variant} required={Boolean(product?.variants?.length)} disabled={variantLocked} onChange={(event) => setForm({ ...form, variant: event.target.value })}><option value="">{product?.variants?.length ? 'Escolha uma opção' : fixedFilamentColor(product) ? 'Cor fixa: ' + fixedFilamentColor(product) : 'Sem variante'}</option>{product?.variants?.map((variant: ProductVariant) => <option key={variant.name}>{variant.name}</option>)}</select></Field>
      {legacyVariantNeedsClassification && <p className="editor-info"><strong>Lote antigo por classificar.</strong><br />Escolha a versão correta uma única vez. Os S/N, vendas, quantidades e histórico não serão alterados.</p>}
      {variantLocked && <p className="editor-info">A opção fica protegida porque este lote já tem vendas ou unidades associadas.</p>}
      {product?.variants?.length ? <p className="editor-info">Selecione a opção com atenção. O stock de cada variante é independente.</p> : null}
    </section>
    <section className="editor-section"><header><span>2</span><div><strong>Origem da compra</strong><small>Dados úteis para custos e rastreabilidade.</small></div></header>
      <div className="form-grid"><Field label="Fornecedor"><input value={form.supplierName} onChange={(event) => setForm({ ...form, supplierName: event.target.value })} /></Field><Field label="Data de compra"><input type="date" value={form.purchaseDate} onChange={(event) => setForm({ ...form, purchaseDate: event.target.value })} /></Field></div>
      <Field label="N.º encomenda fornecedor"><input value={form.supplierOrderId} onChange={(event) => setForm({ ...form, supplierOrderId: event.target.value })} /></Field>
      <div className="form-grid"><Field label="Situação do lote"><select value={form.receiptStatus} disabled={Boolean(lot)} onChange={(event) => setForm({ ...form, receiptStatus: event.target.value })}><option value="IN_TRANSIT">A caminho — não disponibilizar</option><option value="RECEIVED">Já recebido — adicionar ao stock</option></select></Field>{form.receiptStatus === 'IN_TRANSIT' && <Field label="Previsão de chegada"><input type="date" min={form.purchaseDate || undefined} value={form.expectedArrivalDate} onChange={(event) => setForm({ ...form, expectedArrivalDate: event.target.value })} /></Field>}</div>
      <p className={`receipt-status-note ${form.receiptStatus === 'IN_TRANSIT' ? 'incoming' : 'received'}`}>{form.receiptStatus === 'IN_TRANSIT' ? 'Estas unidades ficam registadas como “A caminho”: não aparecem na loja e não podem ser reservadas nem compradas.' : 'Estas unidades entram imediatamente no stock físico e podem ficar disponíveis para compra.'}</p>
      {lot && !lotInTransit && <div className="receipt-correction"><div><strong>Receção confirmada por engano?</strong><small>{receiptBlock ?? 'Volte a colocar o lote como “A caminho”, mantendo a compra, custos e números de série.'}</small></div><button type="button" className="secondary-button" disabled={!adminMutationsAvailable || busy || Boolean(receiptBlock)} onClick={() => void revertReceipt()}><Truck /> Voltar a caminho</button></div>}
      {receiptError && <p className="form-error" role="alert">{receiptError}</p>}
    </section>
    <section className="editor-section"><header><span>3</span><div><strong>Quantidade e custo da compra</strong><small>Indique os totais; as vendas são registadas exclusivamente pelas encomendas.</small></div></header>
      <div className="form-grid"><Field label="Quantidade comprada"><input type="number" min={salesRecorded} value={form.quantityBought} onChange={(event) => setForm({ ...form, quantityBought: event.target.value })} required /></Field><div className="lot-sales-readonly"><span>Vendas registadas</span><strong>{salesRecorded} unidade{salesRecorded === 1 ? '' : 's'}</strong><small>Este número é atualizado pelas encomendas e não pode ser alterado aqui.</small></div></div>
      {canReduceToIdentifiedUnits && <div className="lot-quantity-correction"><div><strong>Foram encontrados apenas {identifiedUnitCount} S/N registados</strong><small>O lote está marcado com {quantityForUnits} unidades, por isso aparecem campos vazios. Se confirmou que nunca existiram mais unidades, use esta correção antes de guardar.</small></div><button type="button" onClick={useIdentifiedUnitsOnly}>Usar só as {identifiedUnitCount} unidades com S/N</button></div>}
      {salesWithoutUnitReference > 0 && <div className="lot-sales-legacy"><p><strong>{salesWithoutUnitReference} venda{salesWithoutUnitReference === 1 ? '' : 's'} anterior(es) sem referência.</strong> A quantidade foi abatida no passado, mas falta associar a encomenda e o S/N.</p><AdvancedToolsDisclosure description="Corrigir vendas históricas sem encomenda nem S/N, após conferência física."><div className="legacy-sale-correction"><div><strong>Corrigir apenas se os S/N ainda estão fisicamente consigo</strong><small>Esta ação repõe no stock somente vendas antigas sem encomenda nem S/N. As vendas normais continuam protegidas e só podem nascer numa encomenda.</small></div><div className="form-grid"><Field label="Unidades a repor"><input type="number" min="1" max={salesWithoutUnitReference} value={legacyCorrectionQuantity} onChange={(event) => setLegacyCorrectionQuantity(event.target.value)} /></Field><Field label="Motivo obrigatório"><input value={legacyCorrectionReason} onChange={(event) => setLegacyCorrectionReason(event.target.value)} placeholder="Ex.: os 2 S/N foram conferidos fisicamente" /></Field></div><button type="button" className="legacy-sale-correction-button" disabled={!adminMutationsAvailable || busy} onClick={() => void correctLegacySale()}>Repor no stock e registar correção</button></div></AdvancedToolsDisclosure></div>}
      <Field label="Total pago pelos produtos"><input type="number" min="0" step="0.01" value={form.grossPurchaseTotal} onChange={(event) => setForm({ ...form, grossPurchaseTotal: event.target.value })} placeholder="Total das unidades, antes do cashback" required /></Field>
      <div className="form-grid"><Field label="Portes do fornecedor"><input type="number" min="0" step="0.01" value={form.supplierShippingCost} onChange={(event) => setForm({ ...form, supplierShippingCost: event.target.value })} /></Field><Field label="Alfândega / outros custos"><input type="number" min="0" step="0.01" value={form.customsCost} onChange={(event) => setForm({ ...form, customsCost: event.target.value })} /></Field></div>
    </section>
    <section className="editor-section cashback-section"><header><span>4</span><div><strong>Cashback</strong><small>Registe o valor total, o estado e quando espera recebê-lo.</small></div></header>
      <div className="form-grid"><Field label="Estado"><select value={form.cashbackStatus} onChange={(event) => {
        const cashbackStatus = event.target.value;
        setForm(cashbackStatus === 'NONE'
          ? { ...form, cashbackStatus, cashbackValue: '', cashbackPlatform: '', cashbackExpectedDate: '', cashbackPaidDate: '' }
          : { ...form, cashbackStatus, cashbackPaidDate: cashbackStatus === 'RECEIVED' ? form.cashbackPaidDate : '' });
      }}><option value="NONE">Sem cashback</option><option value="PENDING">Por receber</option><option value="RECEIVED">Recebido</option><option value="REJECTED">Recusado / expirado</option></select></Field><Field label="Valor total do cashback"><input type="number" min="0.01" max={cashbackMaximum || undefined} step="0.01" required={form.cashbackStatus !== 'NONE'} disabled={form.cashbackStatus === 'NONE'} value={form.cashbackValue} onChange={(event) => setForm({ ...form, cashbackValue: event.target.value })} /></Field></div>
      {form.cashbackStatus !== 'NONE' && <><Field label="Plataforma / campanha"><input value={form.cashbackPlatform} onChange={(event) => setForm({ ...form, cashbackPlatform: event.target.value })} placeholder="Ex.: iGraal, AliExpress, promoção do fornecedor" /></Field><div className="form-grid"><Field label="Previsão de pagamento"><input type="date" value={form.cashbackExpectedDate} onChange={(event) => setForm({ ...form, cashbackExpectedDate: event.target.value })} /></Field>{form.cashbackStatus === 'RECEIVED' && <Field label="Data em que foi recebido"><input type="date" max={today} required value={form.cashbackPaidDate} onChange={(event) => setForm({ ...form, cashbackPaidDate: event.target.value })} /></Field>}</div></>}
    </section>
    <section className="editor-section serial-management"><header><span>5</span><div><strong>Unidades e S/N</strong><small>Leia ou escreva um número por unidade deste lote.</small></div><b>{registeredUnits}/{quantityForUnits}</b></header>
      <div className="serial-quick-entry">
        <label><Barcode /><input ref={serialInputRef} value={nextSerial} onChange={(event) => setNextSerial(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addNextSerial(); } }} placeholder="Leia o próximo S/N e carregue Enter" autoComplete="off" /></label>
        <button type="button" className="camera-button" onClick={() => setScannerOpen(true)}><Camera /> Câmara</button>
        <button type="button" onClick={addNextSerial} disabled={!nextSerial.trim()}>Adicionar</button>
      </div>
      <div className="serial-unit-list">{visibleUnits.map((unit, index) => {
        const locked = Boolean(unit.status && !['AVAILABLE', 'IN_TRANSIT'].includes(unit.status));
        const orderReference = String(unit.soldToOrder ?? '').replace(/^#/, '').trim();
        const code = displayUnitCode(unit);
return <div key={stableUnitId(unit) || index} className={`serial-unit-row ${index >= quantityForUnits ? 'outside-quantity' : ''}`}><span><b>Unidade {index + 1}</b><small>{unit.afterSalesState && unit.afterSalesCaseId ? 'Pós-venda — bloqueada · encomenda #' + orderReference : locked ? unit.status === 'SOLD' ? orderReference ? `Vendida — encomenda #${orderReference}` : 'Venda antiga — referência em falta' : 'Reservada — S/N protegido' : index >= quantityForUnits ? 'Fora da quantidade indicada' : code ? form.receiptStatus === 'IN_TRANSIT' ? 'Identificada · a caminho' : 'Pronta' : 'S/N por registar'}</small></span><div><input value={code} disabled={locked || index >= quantityForUnits} onChange={(event) => setUnitSerial(index, event.target.value)} placeholder="Número de série" />{code && !locked && index < quantityForUnits && <button type="button" className="remove-serial-button" onClick={() => { if (window.confirm(`Retirar o S/N “${code}” deste lote? Use apenas se confirmou que esta unidade não existe fisicamente.`)) removeUnitSerial(index); }} title="Retirar este S/N"><Trash2 /> <span>Retirar</span></button>}</div></div>;
      })}</div>
      <div className="serial-management-footer"><p>{registeredUnits === quantityForUnits ? 'Todas as unidades têm identificação.' : `Faltam registar ${quantityForUnits - registeredUnits} unidade(s). Pode guardar e continuar mais tarde.`}</p><button type="button" onClick={generateInternalSerials} disabled={!quantityForUnits || registeredUnits === quantityForUnits}><Sparkles /> Gerar códigos internos</button></div>
    </section>
    <section className="editor-section lot-calculator"><header><span><Calculator /></span><div><strong>Resultado por produto</strong><small>Cálculo atualizado automaticamente.</small></div></header>
      <div className="calculator-results"><article><CircleDollarSign /><span><small>Custo antes do cashback</small><strong>{calculation.complete ? euro.format(calculation.grossUnitCost) : '—'}</strong></span></article><article className="net-cost"><Sparkles /><span><small>Custo final estimado</small><strong>{calculation.complete ? euro.format(calculation.netUnitCost) : '—'}</strong></span></article></div>
      <div className="form-grid"><Field label="Preço atual da loja (automático)"><input type="text" value={euro.format(catalogSalePrice)} readOnly aria-readonly="true" /></Field><div className={`profit-preview ${calculation.complete && calculation.predictedProfit < 0 ? 'negative' : ''}`}><Truck /><span><small>Lucro previsto por unidade</small><strong>{calculation.complete ? euro.format(calculation.predictedProfit) : '—'}</strong><em>{calculation.complete ? `Margem ${calculation.margin.toFixed(1)}% · envio líquido ${euro.format(calculation.shippingPerSale)}` : 'Preencha o total pago'}</em></span></div></div>
      <p className="editor-info">Este valor vem do catálogo e não pode ser alterado no lote. Para mudar o preço apresentado ao cliente, edite apenas o produto.</p>
      <p className="calculator-note">A previsão assume uma venda individual com envio: acima de 50 € desconta 5,40 € de portes; abaixo de 50 € desconta apenas a diferença entre os portes cobrados e pagos pela loja. O levantamento em loja não terá este custo.</p>
    </section>
    {!adminMutationsAvailable && <p className="safe-action-note">O formulário já está pronto. Guardar será ativado no endereço Vercel de testes.</p>}{error && <p className="form-error">{error}</p>}
    <div className="editor-footer">{lot && <button type="button" className="danger-button" onClick={() => void remove()} disabled={!adminMutationsAvailable || busy}><Trash2 /> Apagar lote</button>}{lotInTransit && <button type="button" className="receive-lot-button" onClick={() => void confirmReceived()} disabled={!adminMutationsAvailable || busy}><CheckCircle2 /> {busy ? 'A confirmar…' : 'Confirmar receção'}</button>}<span /><button type="button" className="secondary-button" onClick={closePreservingDraft}>Fechar</button><button className="save-button" disabled={!adminMutationsAvailable || busy}><Save /> {busy ? 'A guardar…' : 'Guardar lote'}</button></div>
    {scannerOpen && <SerialScanner onClose={() => setScannerOpen(false)} onScan={(value) => { setScannerOpen(false); addSerial(value); }} />}
  </form></EditorFrame>;
}

function EditorFrame({ open, title, subtitle, className = '', onClose, children }: { open: boolean; title: string; subtitle: string; className?: string; onClose: () => void; children: React.ReactNode }) {
  const preventNumberWheel = (event: React.WheelEvent<HTMLElement>) => {
    const target = event.target as HTMLInputElement;
    if (target?.tagName === 'INPUT' && target.type === 'number') target.blur();
  };
  return <>{open && <button className="editor-backdrop" onClick={onClose} aria-label="Fechar editor" />}<aside className={`editor-drawer ${className} ${open ? 'open' : ''}`.trim()} aria-hidden={!open} onWheelCapture={preventNumberWheel}><header><div><p className="eyebrow">{subtitle}</p><h2>{title}</h2></div><button className="icon-button" onClick={onClose}><X /></button></header>{children}</aside></>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="editor-field"><span>{label}</span>{children}</label>; }
