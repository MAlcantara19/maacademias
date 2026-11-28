import { NextResponse } from "next/server";
import { buscarPagamento, clienteAdmin, clienteDoUsuario, darBaixaSePago, tokenDaAcademia } from "@/lib/pixAuto";

export const runtime = "nodejs";

// A tela do aluno pergunta "já caiu?" enquanto o QR está aberto (caso o aviso do Mercado Pago atrase)
export async function GET(req: Request) {
  try {
    const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
    const id = new URL(req.url).searchParams.get("cobranca") || "";
    if (!token || !id) return NextResponse.json({ erro: "Pedido incompleto." }, { status: 400 });
    const { data: c } = await clienteDoUsuario(token).from("cobrancas").select("id, academia_id, status, pix_id").eq("id", id).maybeSingle();
    if (!c) return NextResponse.json({ erro: "Mensalidade não encontrada." }, { status: 404 });
    if (c.status === "paga") return NextResponse.json({ pago: true });
    if (!c.pix_id) return NextResponse.json({ pago: false });
    const admin = clienteAdmin();
    const mp = await tokenDaAcademia(admin, c.academia_id);
    if (!mp) return NextResponse.json({ pago: false });
    const pg = await buscarPagamento(mp, c.pix_id);
    const pago = await darBaixaSePago(admin, c.academia_id, pg);
    return NextResponse.json({ pago, situacao: pg?.status || null });
  } catch (e: any) {
    return NextResponse.json({ erro: String(e?.message || e) }, { status: 500 });
  }
}
