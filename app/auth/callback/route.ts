import { NextResponse } from "next/server";
import { supabaseServidor } from "@/lib/supabase/server";

// Volta do "Entrar com Google": troca o código pela sessão e segue para onde a pessoa ia.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const prox = url.searchParams.get("next") || "";
  // só caminhos do próprio site
  const destino = prox.startsWith("/") && !prox.startsWith("//") ? prox : "/login?google=1";
  if (code) {
    const sb = await supabaseServidor();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL(`/login?erro=${encodeURIComponent("Não deu para entrar com o Google. Tente de novo.")}`, url.origin));
  }
  return NextResponse.redirect(new URL(destino, url.origin));
}
