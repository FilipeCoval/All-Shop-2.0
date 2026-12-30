import React from 'react';
import { STORE_NAME, SUPPORT_EMAIL, SELLER_PHONE } from '../constants';
import { STORE_ADDRESS } from '../storeAddress';
import LoyaltyTerms from './LoyaltyTerms';
import { FileText } from 'lucide-react';

export default function Terms() {
  return <div className="container mx-auto px-4 py-16 max-w-4xl animate-fade-in">
    <div className="text-center mb-12"><FileText size={32} className="mx-auto mb-4 text-primary"/><h1 className="text-4xl font-bold mb-2">Termos e Condições</h1><p className="text-gray-500">Última atualização: 30/12/2026</p></div>
    <div className="bg-white dark:bg-slate-800 p-6 md:p-8 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 space-y-8 text-gray-700 dark:text-gray-200 leading-relaxed">
      <section><h2 className="text-xl font-bold mb-3">1. Identificação e contactos</h2>
      <p>{STORE_NAME} — {STORE_ADDRESS.senderName}, {STORE_ADDRESS.street}, {STORE_ADDRESS.zip} {STORE_ADDRESS.city}, {STORE_ADDRESS.country}. Apoio ao cliente: <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> · <a className="underline" href={`tel:+${SELLER_PHONE}`}>+{SELLER_PHONE}</a>.</p></section>
      <section><h2 className="text-xl font-bold mb-3">2. Produtos, encomendas e pagamento</h2>
      <p>Os preços, opções e condições aplicáveis são apresentados antes da confirmação do pedido. A encomenda pode ser confirmada diretamente no site ou enviada por WhatsApp ou Telegram. A nossa equipa entra em contacto para combinar o pagamento e a entrega; a confirmação não efetua uma cobrança automática. O preço final inclui os descontos aplicáveis e os portes indicados no checkout. Os métodos apresentados são MB Way, transferência bancária, cobrança e outro meio mediante acordo. Alterações posteriores aos preços não alteram uma encomenda já confirmada. Em caso de erro manifesto ou indisponibilidade, contactamos o cliente para resolver a situação, sem prejuízo dos seus direitos legais.</p></section>
      <section><h2 className="text-xl font-bold mb-3">3. Envios e levantamento</h2>
      <p>Para envio normal em Portugal continental, os portes são 4,99 €. Para clientes registados, são gratuitos a partir de 65 € em produtos após descontos aplicáveis. A cobrança tem tarifa própria: 12 € abaixo de 50 € e 7 € a partir desse valor. O levantamento é gratuito, mediante combinação com a equipa, em {STORE_ADDRESS.street}, {STORE_ADDRESS.zip} {STORE_ADDRESS.city}. Os prazos de entrega são estimados e confirmados com a encomenda; pré-reservas e artigos a caminho dependem da disponibilidade anunciada.</p></section>
      <section><h2 className="text-xl font-bold mb-3">4. Garantia legal de conformidade</h2>
      <p>Nos contratos de consumo abrangidos pelo Decreto-Lei n.º 84/2021, os bens móveis novos beneficiam, em regra, de garantia legal de três anos a partir da entrega. Em caso de falta de conformidade, contacte o suporte. A reparação, substituição, redução do preço ou resolução do contrato são aplicáveis nos termos legais, sem custos para o consumidor quando a lei o prevê. Danos causados pelo cliente não constituem por si uma falta de conformidade imputável ao vendedor; nenhuma exclusão limita os direitos legais.</p></section>
      <section><h2 className="text-xl font-bold mb-3">5. Livre resolução e devoluções</h2>
      <p>Nos contratos à distância, o consumidor pode exercer o direito de livre resolução no prazo de 14 dias após a receção do bem, sem indicar motivo, salvo exceções legais. Envie uma declaração inequívoca (por exemplo, email para <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>) com a referência do pedido. Pode usar a declaração «Comunico que resolvo o contrato referente à encomenda [referência], recebida em [data]. Nome, morada e data.»</p>
      <p className="mt-2">Envie os bens no prazo de 14 dias após comunicar a resolução, para a morada acima. O consumidor suporta os custos diretos de devolução quando previamente informado, exceto quando estes sejam da responsabilidade do vendedor. Pode examinar o produto como numa loja; só responde pela depreciação resultante de manuseamento superior ao necessário para verificar a sua natureza, características e funcionamento. A embalagem intacta não é condição geral para exercer o direito.</p>
      <p className="mt-2">O reembolso é efetuado no prazo legal de 14 dias após comunicação da resolução, incluindo o custo do envio normal inicial quando aplicável, pelo mesmo meio de pagamento, salvo acordo sem custos adicionais. Podemos reter o reembolso até receber os bens ou prova de envio, consoante o que ocorrer primeiro, exceto se nos propusermos recolhê-los. As devoluções por defeito ou erro no envio seguem os direitos de conformidade e não estas condições de livre resolução.</p></section>
      <section><h2 className="text-xl font-bold mb-3">6. Reclamações e resolução de litígios</h2>
      <p>Aplica-se a lei portuguesa, sem prejuízo das normas imperativas de proteção do consumidor. Pode contactar o suporte, recorrer ao tribunal legalmente competente ou consultar as entidades de resolução alternativa de litígios de consumo disponíveis no <a className="underline" href="https://www.consumidor.gov.pt/" target="_blank" rel="noreferrer">Portal do Consumidor</a>. Consulte também o <a className="underline" href="https://www.livroreclamacoes.pt/" target="_blank" rel="noreferrer">Livro de Reclamações Eletrónico</a>.</p></section>
      <LoyaltyTerms />
    </div>
  </div>;
}
