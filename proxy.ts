import { SUPABASE_URL, SUPABASE_CHAVE } from "@/lib/supabase/chaves";
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Domínios que mostram a página geral (o resto é domínio próprio de academia)
const PRINCIPAIS = (process.env.NEXT_PUBLIC_DOMINIOS_PRINCIPAIS || "localhost")
  .split(",")
  .map((d) => d.trim().toLowerCase())
  .filter(Boolean);

function eDominioPrincipal(host: string) {
  return (
    PRINCIPAIS.includes(host) ||
    host.endsWith(".vercel.app") ||
    host === "127.0.0.1" ||
    host.startsWith("192.168.")
  );
}

// Descobre a academia pelo domínio próprio (ex.: clubedeluta.com.br)
async function slugDoDominio(host: string): Promise<string | null> {
  const url = `${SUPABASE_URL}/rest/v1/academias?select=slug&ativa=eq.true&dominio=in.(${encodeURIComponent(host)},${encodeURIComponent("www." + host.replace(/^www\./, ""))},${encodeURIComponent(host.replace(/^www\./, ""))})&limit=1`;
  try {
    const r = await fetch(url, {
      headers: {
        apikey: SUPABASE_CHAVE,
        Authorization: `Bearer ${SUPABASE_CHAVE}`,
      },
      next: { revalidate: 300 },
    });
    const dados = await r.json();
    return Array.isArray(dados) && dados[0]?.slug ? dados[0].slug : null;
  } catch {
    return null;
  }
}

const RESERVADOS = new Set(["master", "login", "auth", "api", "dev", "novidades", "planos", "demo", "conheca", "comecar", "convite", "minha-conta", "status", "termos", "privacidade", "placar", "_next"]);

export async function proxy(request: NextRequest) {
  // Sem as chaves do Supabase, não trava o site: deixa abrir a página /status
  if (!SUPABASE_URL || !SUPABASE_CHAVE) return NextResponse.next({ request });

  const host = (request.headers.get("host") || "").split(":")[0].toLowerCase();
  const { pathname } = request.nextUrl;

  // /ats/pagina (ou o antigo /ats/site) → página pública da academia (o /ats abre direto o app para quem já é de lá)
  const site = pathname.match(/^\/([a-z0-9-]+)\/(?:site|pagina|p%C3%A1gina)\/?$/i);
  if (site && !RESERVADOS.has(site[1].toLowerCase())) {
    const url = request.nextUrl.clone();
    url.pathname = `/${site[1]}`; url.searchParams.set("site", "1");
    return NextResponse.rewrite(url);
  }

  // 1) Domínio próprio → reescreve /qualquer-coisa para /<slug>/qualquer-coisa
  let resposta: NextResponse;
  if (!eDominioPrincipal(host) && !pathname.startsWith("/login") && !pathname.startsWith("/auth") && !pathname.startsWith("/convite") && !pathname.startsWith("/comecar") && !pathname.startsWith("/sitemap") && !pathname.startsWith("/robots") && !pathname.startsWith("/status") && !pathname.startsWith("/minha-conta") && !pathname.startsWith("/master") && !pathname.startsWith("/conheca") && !pathname.startsWith("/demo") && !pathname.startsWith("/planos") && !pathname.startsWith("/termos") && !pathname.startsWith("/privacidade")) {
    const slug = await slugDoDominio(host);
    if (slug && !pathname.startsWith(`/${slug}`)) {
      const url = request.nextUrl.clone();
      const pub = /^\/(?:site|pagina|p%C3%A1gina)\/?$/i.test(pathname);
      url.pathname = `/${slug}${pathname === "/" || pub ? "" : pathname}`;
      if (pub) url.searchParams.set("site", "1");
      resposta = NextResponse.rewrite(url);
    } else {
      resposta = NextResponse.next({ request });
    }
  } else {
    resposta = NextResponse.next({ request });
  }

  // 2) Páginas públicas (início, página da academia, planos…) não precisam de login: segue direto
  const precisaSessao = /\/app(\/|$)/.test(pathname) || /\/(checkin|cadastro)(\/|$)/.test(pathname) ||
    ["/login", "/auth", "/convite", "/comecar", "/master", "/minha-conta", "/demo"].some((p) => pathname.startsWith(p));
  if (!precisaSessao) return resposta;

  // 3) Mantém a sessão do Supabase renovada
  const supabase = createServerClient(
    SUPABASE_URL,
    SUPABASE_CHAVE,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(lista) {
          lista.forEach(({ name, value }) => request.cookies.set(name, value));
          lista.forEach(({ name, value, options }) => resposta.cookies.set(name, value, options));
        },
      },
    }
  );
  try {
    await supabase.auth.getClaims(); // confere/renova o login (sem ida ao servidor quando possível)
  } catch {
    // se o Supabase estiver fora do ar, o site continua abrindo
  }

  return resposta;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/|sw.js|modelos-rosto/|favicon.ico|icon-.*|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
