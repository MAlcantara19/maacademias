import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_CHAVE } from "@/lib/supabase/chaves";
import { mandarWhats, temWhatsApi } from "@/lib/mensageiro";

export const runtime = "nodejs";
export const maxDuration = 60;

// Cobrança em lote pelo WhatsApp do sistema (Z-API). Sem a Z-API configurada,
// a tela manda um por um pelo WhatsApp do próprio professor.
export async function GET() {
  return NextResponse.json({ automatico: temWhatsApi() });
}

export async function POST(req: Request) {
  if (!temWhatsApi()) return NextResponse.json({ erro: "O envio automático não está configurado." }, { status: 400 });
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  const { academia_id, itens } = await req.json().catch(() => ({}));
  if (!token || !academia_id || !Array.isArray(itens) || !itens.length) return NextResponse.json({ erro: "Pedido incompleto." }, { status: 400 });
  if (itens.length > 150) return NextResponse.json({ erro: "No máximo 150 de uma vez." }, { status: 400 });

  const comoUsuario = createClient(SUPABASE_URL, SUPABASE_CHAVE, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: pode } = await comoUsuario.rpc("sou_equipe", { acad: academia_id });
  if (!pode) return NextResponse.json({ erro: "Sem permissão." }, { status: 403 });

  let enviados = 0;
  const falhas: string[] = [];
  for (const it of itens) {
    const texto = String(it?.texto || "").slice(0, 3000);
    const ok = texto && (await mandarWhats(it?.telefone, texto));
    if (ok) enviados++; else falhas.push(String(it?.nome || "?"));
    await new Promise((r) => setTimeout(r, 350)); // sem atropelar o WhatsApp
  }
  return NextResponse.json({ enviados, falhas });
}
