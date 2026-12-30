import { createHash } from 'node:crypto';
import { amendmentBlocksDispatch } from '../domain/orderAmendment.js';

export type IzigoCarrier = 'CTT' | 'DPD';
export type IzigoRequest = {
  referencia: string; transportadora: IzigoCarrier; recolha: 'agora' | 'depois';
  destinatario: { nome: string; morada: string; codigo_postal: string; localidade: string; telefone: string; pais: 'PT'; email?: string };
  peso_kg: number; volumes: number;
};
export type IzigoShipment = {
  id: string; referencia: string; transportadora: IzigoCarrier; numero_envio: string;
  estado: 'pendente' | 'enviado' | 'anulado'; recolha: string;
  numero_recolha: string | null; data_recolha: string | null; etiqueta_pdf: string | null; aviso?: string;
};
export class IzigoError extends Error {
  constructor(public status: number, public code: string, message: string, public uncertain = false) { super(message); }
}
export function izigoConfig(env = process.env) {
  const key = env.IZIGO_API_KEY || '';
  const mode = env.IZIGO_MODE || 'test';
  if (!['test', 'live'].includes(mode) || !key.startsWith(mode === 'live' ? 'izg_live_' : 'izg_test_')) {
    throw new IzigoError(503, 'configuracao', 'Configure a chave IziGO no servidor para o ambiente selecionado.');
  }
  const baseUrl = (env.IZIGO_API_BASE_URL || 'https://izigo-backend-1.onrender.com/v1').replace(/\/$/, '');
  const url = new URL(baseUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new IzigoError(503, 'configuracao', 'O endereço da IziGO deve usar HTTPS.');
  return { key, mode, baseUrl };
}
const required = (value: unknown, max: number, label: string) => {
  const result = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!result || result.length > max) throw new IzigoError(400, 'campo_invalido', `${label}: preencha até ${max} caracteres.`);
  return result;
};
export function buildIzigoRequest(orderPath: string, order: Record<string, any>, carrier: unknown, weight: unknown, volumes: unknown): IzigoRequest {
  if (carrier !== 'CTT' && carrier !== 'DPD') throw new IzigoError(400, 'transportadora_invalida', 'Escolha CTT ou DPD.');
  const info = order.shippingInfo || {};
  if (info.deliveryMethod === 'Pickup') throw new IzigoError(409, 'levantamento', 'Esta encomenda é para levantamento em loja.');
  if (info.paymentMethod === 'Cobrança') throw new IzigoError(409, 'cobranca', 'A API IziGO v1 não permite indicar cobrança. Trate este envio na plataforma IziGO.');
  if (!['Pago', 'Processamento'].includes(order.status) || order.awaitingCustomerConfirmation || amendmentBlocksDispatch(order)
    || order.cancellationRequest?.status === 'Pendente' || order.returnRequest?.status === 'Pendente'
    || (order.preorder?.kind === 'PREORDER' && !['BALANCE_RECEIVED', 'FULFILLED'].includes(order.preorder.status))) {
    throw new IzigoError(409, 'encomenda_nao_pronta', 'Confirme o pagamento e os dados da encomenda antes de criar o envio.');
  }
  const kg = Number(weight), count = Number(volumes);
  if (!Number.isFinite(kg) || kg <= 0 || kg > 1000 || !Number.isInteger(count) || count < 1 || count > 99 || kg / count > (carrier === 'CTT' ? 30 : 31.5)) {
    throw new IzigoError(400, 'peso_volumes', 'Verifique o peso total e os volumes: máximo médio de 30 kg na CTT ou 31,5 kg na DPD.');
  }
  const zip = required(info.zip, 8, 'Código postal');
  if (!/^\d{4}-\d{3}$/.test(zip)) throw new IzigoError(400, 'codigo_postal', 'Código postal: use 0000-000.');
  const islands = /^9/.test(zip);
  if ((carrier === 'DPD' && islands) || (carrier === 'CTT' && islands && count !== 1)) throw new IzigoError(400, 'destino', 'Nas ilhas use CTT com um volume por envio.');
  const phone = String(info.phone ?? '').replace(/[\s()-]/g, '').replace(/^(?:\+351|00351)/, '');
  if (!/^\d{9}$/.test(phone)) throw new IzigoError(400, 'telefone', 'O telefone português deve ter nove dígitos.');
  const email = String(info.email ?? '').trim();
  if (email && (email.length > 50 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new IzigoError(400, 'email', 'Verifique o e-mail: máximo de 50 caracteres.');
  return {
    referencia: createHash('sha256').update(orderPath).digest('hex').slice(0, 16),
    transportadora: carrier, recolha: carrier === 'CTT' ? 'depois' : 'agora',
    destinatario: {
      nome: required(info.name, 60, 'Destinatário'),
      morada: required([info.street, info.doorNumber, info.addressExtra].filter(Boolean).join(', '), 60, 'Morada'),
      codigo_postal: zip, localidade: required(info.city, 60, 'Localidade'), telefone: phone, pais: 'PT',
      ...(email ? { email } : {}),
    }, peso_kg: kg, volumes: count,
  };
}

/** No automatic retries: each operation has different uncertainty rules. */
export async function izigoCall(path: string, body?: unknown, pdf = false, fetcher: typeof fetch = fetch) {
  const config = izigoConfig();
  let response: Response;
  try {
    response = await fetcher(`${config.baseUrl}${path}`, {
      method: pdf ? 'GET' : 'POST', redirect: 'error', signal: AbortSignal.timeout(110_000),
      headers: { Authorization: `Bearer ${config.key}`, Accept: pdf ? 'application/pdf' : 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new IzigoError(504, 'resultado_incerto', 'A IziGO não confirmou o resultado. Ao criar, repita com os mesmos dados. Para recolha ou fecho, contacte a IziGO antes de repetir.', true);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null) as any;
    const code = String(data?.erro?.codigo || 'resposta_invalida');
    const uncertain = ['resultado_incerto', 'referencia_incerta', 'operacao_incerta', 'operacao_em_curso'].includes(code) || response.status >= 500;
    throw new IzigoError(response.status, code, String(data?.erro?.mensagem || 'A IziGO não conseguiu concluir o pedido.'), uncertain);
  }
  if (pdf) {
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new IzigoError(502, 'pdf_invalido', 'A etiqueta ainda não está disponível em PDF.');
    return bytes;
  }
  try { return await response.json(); }
  catch { throw new IzigoError(502, 'resultado_incerto', 'A IziGO devolveu uma resposta inválida. Confirme o resultado antes de continuar.', true); }
}
