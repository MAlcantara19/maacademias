import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/supabase/chaves";
import { supabaseServidor } from "@/lib/supabase/server";
import { CONTAS_DEV } from "@/lib/contasDev";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// SÓ PARA TESTE LOCAL: entra numa conta do piloto sem senha (link mágico gerado pelo servidor).
// Trava tripla: modo desenvolvimento + acesso por localhost + só e-mails @example.com.
// Em produção (Vercel) esta rota responde 404.

const LOCAIS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const host = (req.headers.get("host") || "").replace(/:\d+$/, "");
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL || !LOCAIS.has(host)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const json = url.searchParams.get("json") === "1";
  const falha = (m: string, status = 400) => json ? NextResponse.json({ erro: m }, { status }) : new NextResponse(m, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

  const como = url.searchParams.get("como") || "admin";
  const email = (CONTAS_DEV[como]?.email || url.searchParams.get("email") || "").toLowerCase();
  if (!/^[a-z0-9._-]+@example\.com$/.test(email)) return falha("Só contas de teste @example.com.");

  const secreta = process.env.SUPABASE_SECRET_KEY;
  if (!secreta) return falha("Coloque a SUPABASE_SECRET_KEY no .env.local (a mesma da Vercel) e reinicie o npm run dev.", 500);
  const admin = createClient(SUPABASE_URL, secreta, { auth: { persistSession: false } });

  // cria a conta de teste se ainda não existe (sem senha; o perfil liga sozinho pelo e-mail)
  const { error: eCriar } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (eCriar && !/already|registered|exists/i.test(eCriar.message)) return falha(`Não deu para criar a conta de teste: ${eCriar.message}`, 500);

  const { data: link, error: eLink } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const hash = link?.properties?.hashed_token;
  if (eLink || !hash) return falha(`Não deu para gerar o acesso: ${eLink?.message || "sem token"}`, 500);

  const sb = await supabaseServidor();
  const { error: eEntrar } = await sb.auth.verifyOtp({ type: "email", token_hash: hash });
  if (eEntrar) return falha(`Não deu para entrar: ${eEntrar.message}`, 500);

  // pula a tela de boas-vindas nas contas de teste (para os testes de tela não pararem nela)
  const uid = link.user?.id;
  if (uid) await admin.from("perfis").update({ boas_vindas_em: new Date().toISOString() }).eq("user_id", uid).is("boas_vindas_em", null);

  const slug = (url.searchParams.get("slug") || "piloto-completo").replace(/[^a-z0-9-]/g, "");
  const para = url.searchParams.get("para") || "";
  const destino = para.startsWith("/") && !para.startsWith("//") ? para : `/${slug}/app`;
  if (json) return NextResponse.json({ ok: true, email, destino });
  return NextResponse.redirect(new URL(destino, url.origin));
}
