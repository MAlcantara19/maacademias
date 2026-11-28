import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/supabase/chaves";

export const runtime = "nodejs";

// Convite por link → "Criar com e-mail e senha": cria o login já confirmado
// (só com um convite válido). Depois a página entra com essa senha e aceita o convite.
export async function POST(req: Request) {
  const secreta = process.env.SUPABASE_SECRET_KEY;
  if (!secreta) return NextResponse.json({ erro: "Falta a variável SUPABASE_SECRET_KEY no servidor." }, { status: 500 });
  const { codigo, email, senha } = await req.json().catch(() => ({}));
  const e = String(email || "").trim().toLowerCase();
  const s = String(senha || "");
  if (!codigo || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return NextResponse.json({ erro: "Digite um e-mail válido." }, { status: 400 });
  if (s.length < 6) return NextResponse.json({ erro: "A senha precisa de pelo menos 6 caracteres." }, { status: 400 });

  const admin = createClient(SUPABASE_URL, secreta, { auth: { persistSession: false } });
  const { data: c } = await admin.from("convites").select("codigo, usado_em, expira_em, perfis(user_id)")
    .eq("codigo", String(codigo).trim().toUpperCase()).maybeSingle();
  const usado = !c || c.usado_em || (c as any).perfis?.user_id;
  if (usado || new Date(c!.expira_em) < new Date()) return NextResponse.json({ erro: "Este convite não vale mais. Peça um novo para a academia." }, { status: 400 });

  const { error } = await admin.auth.admin.createUser({ email: e, password: s, email_confirm: true });
  if (error) {
    const ja = /already|registered|exists/i.test(error.message);
    return NextResponse.json({ erro: ja ? "Esse e-mail já tem conta. Use “Já tenho conta” e entre com a sua senha." : error.message, ja }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
