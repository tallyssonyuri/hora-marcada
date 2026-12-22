import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code) await (await supabaseServer()).auth.exchangeCodeForSession(code);
  const back = (await cookies()).get("voltar")?.value ?? "";
  // Só caminhos deste site.
  const response = NextResponse.redirect(new URL(/^\/(?![\/\\])/.test(back) ? back : "/meus-agendamentos", url.origin));
  response.cookies.delete({ name: "voltar", path: "/auth" });
  return response;
}
