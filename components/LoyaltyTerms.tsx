import React from 'react';
import { Award } from 'lucide-react';

export default function LoyaltyTerms() {
  return <section id="clube-allpoints" className="space-y-5">
    <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2"><Award size={22} className="text-amber-600"/> 7. Regulamento do Clube AllPoints</h2>
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 text-sm">
      <strong>Programa em vigor desde 2027.</strong> Os níveis e os AllPoints já conquistados mantêm-se. Os novos escalões, AllCoins e Programa de afiliados All-Shop aplicam-se às encomendas elegíveis a partir de 1 de janeiro de 2027, nas condições abaixo. Não são atribuídas recompensas retroativas por compras anteriores.
    </div>
    <div>
      <h3 className="font-bold text-gray-900 mb-2">7.1. Escalões e AllPoints</h3>
      <p>O programa está disponível para clientes registados. O escalão Bronze é atribuído desde o registo; Prata a partir de 250 € e Ouro a partir de 600 € de compras acumuladas elegíveis. Os escalões anteriormente conquistados são preservados, mesmo quando os critérios anteriores eram diferentes. Não há reinício anual dos escalões.</p>
      <p className="mt-2">Nas compras elegíveis, o multiplicador de AllPoints é 1× em Bronze, 1,25× em Prata e 1,5× desde Ouro. Os AllPoints podem ser trocados por vouchers conforme os requisitos, as condições e as disponibilidades apresentados na conta. Os vouchers individuais já resgatados podem ser oferecidos a outra pessoa; cada código mantém o desconto, os requisitos e o limite de uma utilização. As campanhas exclusivas mantêm as regras do respetivo escalão.</p>
      <p className="mt-2">A progressão para Platina, Diamante e Mestre considera a contribuição elegível confirmada das novas compras abrangidas pelo programa de 2027, não apenas o montante gasto. O Clube apresenta o progresso aproximado. As compras anteriores não geram progresso adicional para estes três escalões. A progressão e as novas recompensas exigem conta associada e elegibilidade registada na criação do pedido, incluindo pré-reservas efetuadas com sessão iniciada e encomendas novas registadas pela administração com associação explícita ao cliente. Pedidos sem esse registo não geram retroativamente as novas recompensas.</p>
    </div>
    <p>O bónus de aniversário é de 100 AllPoints, atribuído automaticamente uma vez por ano, com a data de nascimento válida guardada no perfil. Não exige início de sessão no próprio dia. Se uma execução falhar, o sistema recupera o dia anterior sem duplicar o bónus.</p>
    <div>
      <h3 className="font-bold text-gray-900 mb-2">7.2. Benefícios por escalão</h3>
      <ul className="list-disc pl-5 space-y-1">
        <li>Bronze: recompensas e vouchers AllPoints.</li>
        <li>Prata: acesso a ofertas exclusivas quando disponíveis.</li>
        <li>Ouro: acesso antecipado a campanhas selecionadas e prioridade no atendimento.</li>
        <li>Platina: campanhas e recompensas exclusivas.</li>
        <li>Diamante: prioridade na gestão das pré-reservas e ofertas selecionadas.</li>
        <li>Mestre: AllCoins nas próprias compras elegíveis e possibilidade de aderir ao programa de afiliados, após ativação.</li>
      </ul>
      <p className="mt-2">Os benefícios dos escalões anteriores mantêm-se. As campanhas podem ter datas, escalões específicos, produtos ou categorias elegíveis, valor mínimo, limite de desconto, custo em AllPoints e limites de utilização. A elegibilidade é conferida na compra. A prioridade no atendimento e nas pré-reservas não garante resposta imediata, prazo fixo, disponibilidade de produto ou reserva automática de stock.</p>
    </div>
    <div>
      <h3 className="font-bold text-gray-900 mb-2">7.3. AllCoins — recompensa pessoal</h3>
      <p>Quando a carteira estiver ativa, os membros Mestre à data da compra podem receber 1% do valor efetivamente pago pelos produtos elegíveis, depois dos descontos e sem portes. A atribuição depende da confirmação do pagamento, entrega, custos e elegibilidade da encomenda. Não existe um direito automático a recompensa por todas as compras.</p>
      <p className="mt-2">A contribuição da venda corresponde ao valor dos produtos pagos e portes cobrados, deduzidos o custo de aquisição (considerando cashback efetivamente recebido) e os portes suportados pela loja, com os ajustamentos financeiros confirmados quando aplicáveis. Só são atribuídos AllCoins quando a contribuição após as recompensas aplicáveis respeita a margem mínima de 5% sobre o valor pago pelos produtos. A recompensa é confirmada apenas após a validação e decorridos pelo menos 14 dias da entrega. Encomendas com devoluções, reembolsos ou custos por conferir ficam sujeitas a análise.</p>
      <p className="mt-2"><strong>1 AllCoin equivale a 1 € de desconto</strong> em produtos na loja. O saldo disponível pode ser utilizado até ao valor elegível dos produtos, não nos portes. Não acumula com cupões, incluindo vouchers AllPoints. Os AllCoins não são dinheiro, não podem ser comprados, transferidos nem levantados. Cancelamentos e devoluções podem implicar correção ou reversão das recompensas, saldo, qualificação do convite e progressão resultante da encomenda, conforme a sua validação. Num reembolso integral confirmado, o saldo AllCoins utilizado é reposto; numa devolução parcial, a recompensa é recalculada sobre a compra restante. As correções de reembolsos são refletidas nos movimentos da conta.</p>
    </div>
    <div>
      <h3 className="font-bold text-gray-900 mb-2">7.4. Programa de afiliados All-Shop</h3>
      <p>A adesão é opcional para membros Mestre com o programa ativo. O afiliado partilha o seu código ou ligação de recomendação para convidar novos clientes. O convite deve ser associado antes da primeira compra do novo cliente; a qualificação exige uma compra confirmada de pelo menos 50 € em produtos, após descontos e sem portes, e contribuição de pelo menos 5%. O convidado recebe 100 AllPoints uma única vez após a confirmação.</p>
      <p className="mt-2">A ligação confirmada mantém-se para compras futuras elegíveis do cliente diretamente associado, sem necessidade de repetir o código. Se o afiliado for Mestre e estiver ativo à data da compra e o programa estiver em vigor, pode receber 1% da contribuição real da venda, não 1% do valor total da encomenda. Aplicam-se os mesmos critérios de confirmação, margem mínima após recompensas e eventuais reversões descritos acima. Não existem equipas, comissões indiretas nem recompensas do novo programa pelo simples registo.</p>
      <p className="mt-2">O programa anterior de convites terminou em 31 de dezembro de 2026. Desde 1 de janeiro de 2027, não se atribuem as recompensas antigas pelo simples registo. O bónus do novo convite depende da primeira compra elegível confirmada.</p>
    </div>
    <div>
      <h3 className="font-bold text-gray-900 mb-2">7.5. Conquistas anuais e avaliações</h3>
      <p>As medalhas anuais registam o escalão conquistado no respetivo ano. Durante o ano, a medalha é uma previsão; o histórico torna-se definitivo após o fecho e a conferência. As medalhas confirmadas ficam no perfil e podem acompanhar o nome apresentado nas avaliações, de acordo com a preferência do cliente. Esta preferência pode ser alterada na área de conquistas.</p>
    </div>
    <div>
      <h3 className="font-bold text-gray-900 mb-2">7.6. Consulta e esclarecimentos</h3>
      <p>Consulta o teu saldo, o estado do programa, as campanhas disponíveis e as conquistas na <a href="#allpoints" className="text-primary font-semibold underline">área do Clube AllPoints</a>. A informação de elegibilidade é validada pelo sistema. Se tiveres dúvidas ou detetares uma diferença, contacta o suporte. Este regulamento não limita os direitos legais do consumidor.</p>
    </div>
  </section>;
}
