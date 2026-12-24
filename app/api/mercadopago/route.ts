import { after } from "next/server";
import { processQueue } from "@/lib/mail";
import { chargeAccount, syncCharge, validSignature } from "@/lib/mercadopago";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

/** Aviso de pagamento. O corpo não é levado a sério: o status é sempre perguntado ao Mercado Pago. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { data?: { id?: string } } | null;
  const id = String(new URL(request.url).searchParams.get("data.id") ?? body?.data?.id ?? "");
  try {
    // A assinatura é a da conta do salão que criou a cobrança.
    const account = /^ORD[A-Z0-9]{5,64}$/i.test(id) ? await chargeAccount(id) : null;
    const secret = account?.secret || process.env.MERCADOPAGO_WEBHOOK_SECRET;
    if (secret && !validSignature(request.headers, id, secret)) return new Response("Assinatura inválida", { status: 401 });
    const result = await syncCharge(id, account);
    if (result === "confirmed") after(async () => { await processQueue(supabaseService()); });
  } catch (e) {
    console.error(e);
    return new Response("Tente de novo", { status: 500 });
  }
  return new Response("ok");
}
