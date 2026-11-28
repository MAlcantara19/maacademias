import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_CHAVE } from "@/lib/supabase/chaves";
import { guardarBackup, listarBackups } from "@/lib/backupGuardado";

export const runtime = "nodejs";
export const maxDuration = 60;

async function admDaAcademia(req: Request, academia: string) {
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  if (!token || !/^[0-9a-f-]{36}$/.test(academia)) return null;
  const comoUsuario = createClient(SUPABASE_URL, SUPABASE_CHAVE, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: pode } = await comoUsuario.rpc("sou_admin", { acad: academia });
  if (!pode || !process.env.SUPABASE_SECRET_KEY) return null;
  return createClient(SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
}

// GET  ?academia=… → os backups automáticos guardados (links que valem 1 hora). Só o admin.
// POST {academia_id} → guarda um backup agora.
export async function GET(req: Request) {
  const academia = new URL(req.url).searchParams.get("academia") || "";
  const admin = await admDaAcademia(req, academia);
  if (!admin) return NextResponse.json({ erro: "Só o admin da academia." }, { status: 403 });
  try { return NextResponse.json({ backups: await listarBackups(admin, academia) }); }
  catch (e: any) { return NextResponse.json({ erro: String(e?.message || e) }, { status: 500 }); }
}

export async function POST(req: Request) {
  const { academia_id } = await req.json().catch(() => ({}));
  const admin = await admDaAcademia(req, academia_id || "");
  if (!admin) return NextResponse.json({ erro: "Só o admin da academia." }, { status: 403 });
  try {
    const { data: a } = await admin.from("academias").select("id, nome").eq("id", academia_id).maybeSingle();
    if (!a) return NextResponse.json({ erro: "Academia não encontrada." }, { status: 404 });
    return NextResponse.json(await guardarBackup(admin, a));
  } catch (e: any) {
    const m = String(e?.message || e);
    return NextResponse.json({ erro: /bucket|not found/i.test(m) ? "Rode o ATUALIZAR-35.sql (ele cria o espaço dos backups)." : m }, { status: 500 });
  }
}
