import { NextResponse } from "next/server";
import { supabaseServidor } from "@/lib/supabase/server";

// Volta do "Entrar com Google": troca o código pela sessão e segue para onde a pessoa ia.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const prox = url.searchParams.get("next") || "";
  // só caminhos do próprio site
  const destino = prox.startsWith("/") && !prox.startsWith("//") ? prox : "/login?google=1";
  // ligar o Google em Minha conta: erro volta para lá (a pessoa continua logada)
  const ligando = destino.includes("google=ligado");
  const voltarComErro = (m: string) => NextResponse.redirect(new URL(`${destino.replace(/[?&]google=ligado/, "")}${destino.includes("?") && !/\?google=ligado/.test(destino) ? "&" : "?"}google_erro=${encodeURIComponent(m)}`, url.origin));
  const erroUrl = url.searchParams.get("error_description");
  if (erroUrl && ligando) {
    return voltarComErro(/already linked|already exists/i.test(erroUrl) ? "Essa conta Google já está ligada a outro login." : erroUrl);
  }
  if (code) {
    const sb = await supabaseServidor();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (error && ligando) return voltarComErro("Não deu para ligar o Google. Tente de novo.");
    if (error) return NextResponse.redirect(new URL(`/login?erro=${encodeURIComponent("Não deu para entrar com o Google. Tente de novo.")}`, url.origin));
  }
  return NextResponse.redirect(new URL(destino, url.origin));
}
