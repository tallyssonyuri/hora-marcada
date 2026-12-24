import { timingSafeEqual } from "node:crypto";
import { processQueue } from "@/lib/mail";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

/** Envia os e-mails pendentes. Com ?diario=1, também prepara a agenda do dia e limpa registros temporários. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) return new Response("Não autorizado", { status: 401 });
  const db = supabaseService();
  if (!db) return Response.json({ erro: "SUPABASE_SECRET_KEY ausente" }, { status: 503 });
  if (new URL(request.url).searchParams.has("diario")) {
    const { error } = await db.rpc("daily_routine");
    if (error) return Response.json({ erro: error.message }, { status: 500 });
  }
  // Vários salões enchem a fila: envia lote a lote, com um teto para caber no tempo da função.
  const total = await processQueue(db);
  for (let batch = 1; batch < 10 && total.sent + total.failed === batch * 20; batch++) {
    const next = await processQueue(db);
    total.sent += next.sent; total.failed += next.failed;
  }
  return Response.json(total);
}
