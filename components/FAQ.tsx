
import React, { useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp, MessageCircle, Truck, CreditCard, ShieldCheck } from 'lucide-react';
import { SELLER_PHONE } from '../constants';
import { STORE_ADDRESS } from '../storeAddress';

const FAQ: React.FC = () => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const faqs = [
    {
      question: "Como faço uma encomenda?",
      answer: "É muito simples! Adicione os produtos ao carrinho, clique em 'Finalizar Compra' e confirme diretamente no site ou, se preferir, envie o pedido via WhatsApp ou Telegram. A nossa equipa entrará em contacto para combinar o pagamento e a entrega."
    },
    {
      question: "Quais são os métodos de pagamento aceites?",
      answer: "Podes escolher MB Way, transferência bancária, pagamento à cobrança ou outro meio mediante acordo com a equipa."
    },
    {
      question: "Quanto tempo demora a entrega?",
      answer: "Enviamos apenas para Portugal continental. A preparação de artigos disponíveis demora normalmente 1–3 dias úteis e a entrega 1–3 dias úteis após expedição. Confirma o prazo com a equipa, especialmente para pré-reservas e artigos a caminho."
    },
    {
      question: "Os produtos têm garantia?",
      answer: "Sim! Todos os equipamentos novos têm garantia de 3 Anos, conforme a lei portuguesa. Guarde o comprovativo de compra/fatura para acionar a garantia se necessário."
    },
    {
      question: "Posso levantar a encomenda em mão?",
      answer: `Sim, o levantamento é gratuito mediante combinação prévia em ${STORE_ADDRESS.street}, ${STORE_ADDRESS.zip} ${STORE_ADDRESS.city}. Escolhe levantamento no checkout.`
    },
    {
      question: "Enviam o número de seguimento (Tracking)?",
      answer: "Sim. Assim que a encomenda for expedida pelos CTT ou transportadora, enviamos o código de rastreio para que possa acompanhar a entrega."
    },
    {
      question: "Vou perder o meu nível ou os AllPoints em 2027?",
      answer: "Não. Manténs o escalão conquistado e os AllPoints da tua conta. A progressão para Platina, Diamante e Mestre considera a contribuição elegível confirmada das novas compras abrangidas pelo programa de 2027."
    },
    {
      question: "Qual é a diferença entre AllPoints e AllCoins?",
      answer: "Os AllPoints são pontos que podes trocar por vouchers. Os AllCoins, previstos para o nível Mestre após ativação, equivalem a descontos (1 AllCoin = 1 €). Não são dinheiro e não acumulam com cupões, incluindo vouchers AllPoints."
    },
    {
      question: "Quando recebo AllCoins?",
      answer: "Depois da ativação, as compras elegíveis podem gerar recompensas após confirmação do pagamento, custos, margem e pelo menos 14 dias da entrega. A recompensa pessoal é 1% do valor dos produtos pagos após descontos, sem portes. A de recomendação é 1% da contribuição real da venda."
    },
    {
      question: "Como funciona o programa Programa de afiliados All-Shop?",
      answer: "Depois de ativado, os membros Mestre podem aderir voluntariamente. O convidado recebe 100 AllPoints após a primeira compra elegível confirmada de pelo menos 50 € em produtos, sem portes e após descontos. A recomendação gera AllCoins sobre a contribuição das vendas elegíveis de clientes diretamente associados, sujeita à margem mínima."
    },
    {
      question: "Como funcionam as medalhas anuais?",
      answer: "A medalha do ano atual é uma previsão. Após o fecho e a conferência, o escalão anual fica guardado no teu perfil. Podes escolher se as medalhas confirmadas aparecem junto ao teu nome nas avaliações."
    }
  ];

  return (
    <div className="container mx-auto px-4 py-16 max-w-4xl animate-fade-in">
      <div className="text-center mb-12">
        <div className="inline-flex items-center justify-center p-3 bg-indigo-50 rounded-full text-indigo-600 mb-4">
            <HelpCircle size={32} />
        </div>
        <h1 className="text-4xl font-bold text-gray-900 mb-4">Perguntas Frequentes</h1>
        <p className="text-gray-600">
            Reunimos as dúvidas mais comuns dos nossos clientes. <br/>
            Se não encontrar a resposta aqui, fale connosco no WhatsApp.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16">
          <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm text-center">
              <Truck className="mx-auto text-blue-500 mb-3" size={24} />
              <h3 className="font-bold text-gray-900">Entregas Rápidas</h3>
              <p className="text-sm text-gray-500 mt-1">1-3 dias úteis</p>
          </div>
          <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm text-center">
              <CreditCard className="mx-auto text-green-500 mb-3" size={24} />
              <h3 className="font-bold text-gray-900">Vários Métodos</h3>
              <p className="text-sm text-gray-500 mt-1">MB Way, transferência e cobrança</p>
          </div>
          <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm text-center">
              <ShieldCheck className="mx-auto text-indigo-500 mb-3" size={24} />
              <h3 className="font-bold text-gray-900">Garantia 3 Anos</h3>
              <p className="text-sm text-gray-500 mt-1">Em todos os produtos</p>
          </div>
      </div>

      <div className="space-y-4">
        {faqs.map((faq, idx) => (
          <div 
            key={idx} 
            className={`bg-white rounded-xl border transition-all duration-300 overflow-hidden ${openIndex === idx ? 'border-primary shadow-md' : 'border-gray-200 hover:border-blue-300'}`}
          >
            <button 
                onClick={() => setOpenIndex(openIndex === idx ? null : idx)}
                className="w-full flex items-center justify-between p-6 text-left focus:outline-none"
            >
                <span className={`font-bold text-lg ${openIndex === idx ? 'text-primary' : 'text-gray-800'}`}>
                    {faq.question}
                </span>
                {openIndex === idx ? <ChevronUp className="text-primary" /> : <ChevronDown className="text-gray-400" />}
            </button>
            
            <div 
                className={`px-6 text-gray-600 leading-relaxed transition-all duration-300 ease-in-out ${openIndex === idx ? 'max-h-96 pb-6 opacity-100' : 'max-h-0 opacity-0'}`}
            >
                {faq.answer}
            </div>
          </div>
        ))}
      </div>

      <p className="mt-6 text-center"><a href="#terms" className="font-semibold text-primary underline">Consultar o regulamento completo do Clube AllPoints</a></p>
      <div className="mt-16 bg-gray-50 rounded-2xl p-8 text-center">
          <h3 className="text-xl font-bold text-gray-900 mb-2">Ainda tem dúvidas?</h3>
          <p className="text-gray-600 mb-6">A nossa equipa de suporte está disponível para ajudar.</p>
          <a 
            href={`https://wa.me/${SELLER_PHONE}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-8 py-3 rounded-full font-bold transition-all shadow-lg shadow-green-200"
          >
              <MessageCircle size={20} /> Falar no WhatsApp
          </a>
      </div>
    </div>
  );
};

export default FAQ;
