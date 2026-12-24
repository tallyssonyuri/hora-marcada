import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { RESERVED } from "@/lib/salon";

// Páginas que existem em cada salão: /nome-do-salao/... abre a mesma página, com o salão no cabeçalho.
const PAGES: Record<string, string> = {
  "": "/", agendar: "/agendar", "meus-agendamentos": "/meus-agendamentos", privacidade: "/privacidade",
  "nova-senha": "/nova-senha", "manifest.webmanifest": "/manifest.webmanifest", icone: "/icone", admin: "/admin/login",
};

/** Diz de qual salão é o pedido e renova o token de sessão. */
export async function proxy(request: NextRequest) {
  const [first = "", second = "", ...rest] = request.nextUrl.pathname.split("/").filter(Boolean);
  const salon = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(first) && !RESERVED.includes(first) && !rest.length ? first : "";
  const page = salon ? PAGES[second] : undefined;

  const respond = () => {
    const headers = new Headers(request.headers);
    // Só o proxy define estes cabeçalhos.
    for (const h of ["x-salao", "x-area", "x-token"]) headers.delete(h);
    if (page) headers.set("x-salao", salon);
    else if ((first === "admin" && second !== "login") || first === "minha-agenda") headers.set("x-area", "admin");
    else if (first === "agendamento" && /^[0-9a-f]{64}$/.test(second)) headers.set("x-token", second);
    if (!page) return NextResponse.next({ request: { headers } });
    const url = request.nextUrl.clone();
    url.pathname = page;
    return NextResponse.rewrite(url, { request: { headers } });
  };

  let response = respond();
  const db = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = respond();
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  await db.auth.getUser();
  return response;
}

export const config = { matcher: ["/((?!_next/|api/|marca/|.*\\.(?:png|jpg|svg|ico|txt)$).*)"] };
