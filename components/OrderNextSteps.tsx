import { useState } from 'react';
import { Copy, MessageCircle, Send } from 'lucide-react';
import { SELLER_PHONE, TELEGRAM_ORDER_SUPPORT } from '../constants';
import { isNativeAllShopApp } from '../src/native/nativeRuntime';
import { needsOrderConfirmation, orderContactLinks, orderReference, type ContactOrder } from '../src/domain/orderContact';

/** Opening a conversation never writes an order, a payment or a sent-message flag. */
export default function OrderNextSteps({ order, created = false }: { order: ContactOrder; created?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const links = orderContactLinks(order.id, SELLER_PHONE, TELEGRAM_ORDER_SUPPORT);
  const draft = needsOrderConfirmation(order);
  const cashOnDelivery = order.status === 'Enviado' && order.shippingInfo?.paymentMethod === 'Cobrança';
  const copy = async () => {
    setCopyError(false);
    try { await navigator.clipboard.writeText(orderReference(order.id)); setCopied(true); }
    catch {
      const input = document.createElement('textarea');
      input.value = orderReference(order.id); input.style.position = 'fixed'; input.style.left = '-9999px';
      document.body.appendChild(input); input.select();
      try { const success = document.execCommand('copy'); setCopied(success); setCopyError(!success); }
      catch { setCopyError(true); }
      finally { input.remove(); }
    }
  };
  // Capacitor opens external HTTPS navigation through Android ACTION_VIEW,
  // preserving its WebView. Browsers/PWAs retain the confirmation in a new tab.
  const target = isNativeAllShopApp ? '_self' : '_blank';
  return <section aria-label={`Próximo passo da encomenda ${orderReference(order.id)}`} className="w-full rounded-xl border border-blue-200 bg-blue-50 p-4 text-left text-sm text-blue-950 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-100">
    <h4 className="font-bold">{draft ? 'Confirmar a encomenda' : cashOnDelivery ? 'Pagamento na entrega' : 'Combinar pagamento e entrega'}</h4>
    <p className="mt-2">{draft ? 'Este pedido ainda aguarda a sua confirmação na loja. Confirme a encomenda para a equipa a poder processar.' : cashOnDelivery ? 'A encomenda já foi expedida com pagamento à cobrança. O pagamento será tratado na entrega; pode falar com a equipa para acompanhar os próximos passos.' : 'A encomenda já está registada e visível para a nossa equipa, mesmo que não envie mensagem. A equipa entrará em contacto para combinar o pagamento e a entrega ou levantamento.'}</p>
    {created && <p className="mt-2">Não foi efetuada nenhuma cobrança automática. Pode consultar o estado atualizado na área de cliente ou no rastreio da encomenda.</p>}
    {Number(order.amendmentPayment?.due) > 0 && <p className="mt-2">Combine com a equipa o pagamento do saldo da alteração.</p>}
    <p className="mt-2">Se preferir, continue a conversa com a referência preenchida:</p>
    <div className="mt-3 flex flex-wrap gap-2">
      <a href={links.whatsapp} target={target} rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-green-700 px-4 py-3 font-bold text-white"><MessageCircle size={18} aria-hidden="true"/> Continuar pelo WhatsApp</a>
      <a href={links.telegram} target={target} rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-3 font-bold text-white"><Send size={18} aria-hidden="true"/> Continuar pelo Telegram</a>
      <button type="button" onClick={() => void copy()} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-blue-300 px-3 py-2 font-semibold"><Copy size={16} aria-hidden="true"/>{copied ? 'Referência copiada' : 'Copiar referência'}</button>
    </div>
    {copyError && <p role="status" className="mt-2 text-xs">Não foi possível copiar. Selecione o número da encomenda apresentado acima.</p>}
    <p className="mt-3 text-xs">Abrir a aplicação apenas prepara a conversa. Reveja a mensagem e envie-a se quiser; o pagamento será confirmado pela equipa.</p>
  </section>;
}
