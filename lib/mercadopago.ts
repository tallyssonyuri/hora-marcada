import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { siteUrl } from "./mail";
import { supabaseService } from "./supabase-service";

// Orders API do Mercado Pago. O endereço só muda nos testes.
const api = () => process.env.MERCADOPAGO_API_URL ?? "https://api.mercadopago.com";
export const mercadoPagoReady = () => !!process.env.MERCADOPAGO_ACCESS_TOKEN;

type Order = {
  id: string; status: string; total_amount?: string;
  transactions?: { payments?: { payment_method?: { qr_code?: string; qr_code_base64?: string } }[] };
};
export type PendingCharge = { id: string; cents: number; due: string; name: string; email: string; provider_id: string | null };

async function call(path: string, init: RequestInit = {}): Promise<Order> {
  const res = await fetch(api() + path, {
    ...init, cache: "no-store", signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`, "content-type": "application/json", ...init.headers },
  });
  // Nunca registre o corpo da resposta: ele pode trazer dados de quem paga.
  if (!res.ok) throw new Error(`Mercado Pago respondeu HTTP ${res.status}`);
  return res.json();
}

// O e-mail é obrigatório para o Mercado Pago; quem não informou recebe um endereço sem caixa.
// "localhost" e endereços numéricos são recusados por eles.
const fallbackEmail = (id: string) => {
  const host = new URL(siteUrl()).hostname;
  return `reserva-${id}@${/\.[a-z]{2,}$/i.test(host) ? host : "example.com"}`;
};

/** Cria o Pix de uma reserva. O identificador da reserva impede cobrança repetida. */
async function createPix(c: PendingCharge) {
  const amount = (c.cents / 100).toFixed(2);
  const minutes = Math.max(30, Math.ceil((Date.parse(c.due) - Date.now()) / 60_000));
  const order = await call("/v1/orders", {
    method: "POST", headers: { "x-idempotency-key": c.id },
    body: JSON.stringify({
      type: "online", processing_mode: "automatic", external_reference: c.id, total_amount: amount,
      payer: { email: c.email || fallbackEmail(c.id), first_name: c.name.split(" ")[0] },
      transactions: { payments: [{ amount, payment_method: { id: "pix", type: "bank_transfer" }, expiration_time: `PT${minutes}M` }] },
    }),
  });
  const pix = order.transactions?.payments?.[0]?.payment_method;
  if (!pix?.qr_code) throw new Error("Mercado Pago não devolveu o código Pix");
  return { provider: order.id, code: pix.qr_code, qr: pix.qr_code_base64 ?? "" };
}

/** Pergunta ao Mercado Pago se a cobrança foi paga e, se foi, confirma a reserva. */
export async function syncCharge(providerId: string) {
  const db = supabaseService();
  if (!db || !mercadoPagoReady() || !/^ORD[A-Z0-9]{5,64}$/i.test(providerId)) return "unknown";
  const order = await call(`/v1/orders/${providerId}`);
  if (order.status !== "processed") return "waiting";
  const { data, error } = await db.rpc("settle_deposit", { p_provider: providerId, p_cents: Math.round(Number(order.total_amount) * 100) });
  if (error) throw new Error(`Falha ao confirmar o sinal: ${error.message}`);
  return data as string;
}

/** Gera a cobrança se ainda não houver; se houver, confere o pagamento. */
export async function checkCharge(token: string) {
  const db = supabaseService();
  if (!db || !mercadoPagoReady()) return "unavailable";
  const { data } = await db.rpc("pending_charge", { p_token: token });
  const charge = data as PendingCharge | null;
  if (!charge) return "none";
  if (charge.provider_id) return syncCharge(charge.provider_id);
  const pix = await createPix(charge);
  const saved = await db.rpc("save_charge", { p_id: charge.id, p_provider: pix.provider, p_code: pix.code, p_qr: pix.qr });
  if (saved.error) throw new Error(`Falha ao guardar a cobrança: ${saved.error.message}`);
  return "created";
}

/** Confere a assinatura do aviso (mesmo cálculo do SDK oficial). */
export function validSignature(headers: Headers, dataId: string, secret: string) {
  const parts = Object.fromEntries((headers.get("x-signature") ?? "").split(",").map((p) => p.trim().split("=")));
  const requestId = headers.get("x-request-id");
  const manifest = `id:${dataId};${requestId ? `request-id:${requestId};` : ""}ts:${parts.ts};`;
  const expected = Buffer.from(createHmac("sha256", secret).update(manifest).digest("hex"));
  const given = Buffer.from(parts.v1 ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
