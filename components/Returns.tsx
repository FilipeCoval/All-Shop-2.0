import React from 'react';
import { RefreshCw, CheckCircle, Package, Mail } from 'lucide-react';
import { SUPPORT_EMAIL } from '../constants';
import { STORE_ADDRESS } from '../storeAddress';

const Returns: React.FC = () => (
  <div className="container mx-auto px-4 py-16 max-w-4xl animate-fade-in">
    <div className="text-center mb-12">
      <RefreshCw size={32} className="mx-auto mb-4 text-primary"/>
      <h1 className="text-4xl font-bold mb-4">Trocas e Devoluções</h1>
      <p className="text-gray-600 dark:text-gray-300">Saiba como proceder caso precise de trocar ou devolver um artigo.</p>
    </div>
    <div className="grid gap-8">
      <section className="bg-white dark:bg-slate-800 p-6 md:p-8 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 text-gray-700 dark:text-gray-200 leading-relaxed">
        <h2 className="text-2xl font-bold mb-4 flex items-center gap-2"><Package className="text-primary"/> Direito de livre resolução (14 dias)</h2>
        <p>Nos contratos à distância, o consumidor pode exercer o direito de livre resolução no prazo de 14 dias após a receção do bem, sem indicar motivo, salvo exceções legais. Envie uma declaração inequívoca (por exemplo, email para <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>) com a referência do pedido. Pode usar a declaração «Comunico que resolvo o contrato referente à encomenda [referência], recebida em [data]. Nome, morada e data.»</p>
      <p className="mt-2">Envie os bens no prazo de 14 dias após comunicar a resolução, para a morada de devolução indicada abaixo. O consumidor suporta os custos diretos de devolução quando previamente informado, exceto quando estes sejam da responsabilidade do vendedor. Pode examinar o produto como numa loja; só responde pela depreciação resultante de manuseamento superior ao necessário para verificar a sua natureza, características e funcionamento. A embalagem intacta não é condição geral para exercer o direito.</p>
      <p className="mt-2">O reembolso é efetuado no prazo legal de 14 dias após comunicação da resolução, incluindo o custo do envio normal inicial quando aplicável, pelo mesmo meio de pagamento, salvo acordo sem custos adicionais. Podemos reter o reembolso até receber os bens ou prova de envio, consoante o que ocorrer primeiro, exceto se nos propusermos recolhê-los. As devoluções por defeito ou erro no envio seguem os direitos de conformidade e não estas condições de livre resolução.</p>
        <div className="mt-4 rounded-lg bg-gray-50 dark:bg-slate-900 p-4">
          <h3 className="font-semibold">Morada de devolução</h3>
          <p>{STORE_ADDRESS.senderName}<br/>{STORE_ADDRESS.street}<br/>{STORE_ADDRESS.zip} {STORE_ADDRESS.city}, {STORE_ADDRESS.country}</p>
        </div>
      </section>
      <section className="bg-white dark:bg-slate-800 p-6 md:p-8 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 text-gray-700 dark:text-gray-200 leading-relaxed">
        <h2 className="text-2xl font-bold mb-4 flex items-center gap-2"><CheckCircle className="text-green-600"/> Garantia legal de conformidade</h2>
        <p>Nos contratos de consumo abrangidos pelo Decreto-Lei n.º 84/2021, os bens móveis novos beneficiam, em regra, de garantia legal de três anos a partir da entrega. Em caso de falta de conformidade, contacte o suporte. A reparação, substituição, redução do preço ou resolução do contrato são aplicáveis nos termos legais, sem custos para o consumidor quando a lei o prevê. Danos causados pelo cliente não constituem por si uma falta de conformidade imputável ao vendedor; nenhuma exclusão limita os direitos legais.</p>
      </section>
      <section className="bg-blue-50 dark:bg-slate-800 p-6 md:p-8 rounded-2xl border border-blue-100 dark:border-slate-700 text-gray-700 dark:text-gray-200">
        <h2 className="text-xl font-bold mb-4 flex items-center gap-2"><Mail className="text-primary"/> Como iniciar um processo</h2>
        <ol className="list-decimal pl-5 space-y-3">
          <li>Contacte o <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>suporte</a> com a referência da encomenda.</li>
          <li>Proteja o artigo para o transporte e inclua os acessórios fornecidos. Se for uma devolução por defeito ou erro no envio, contacte-nos para organizar a recolha ou o envio.</li>
          <li>Após receção e verificação, processamos a troca ou o reembolso em até 5 dias, sem prejuízo dos prazos legais aplicáveis e da possibilidade de apresentar prova de envio.</li>
        </ol>
        <p className="mt-4">Consulte também os <a className="underline font-semibold" href="/#terms">Termos e Condições</a>.</p>
      </section>
    </div>
  </div>
);

export default Returns;
