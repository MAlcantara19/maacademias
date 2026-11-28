import { NextResponse } from "next/server";
import { buscarPagamento, clienteAdmin, darBaixaSePago, tokenDaAcademia } from "@/lib/pixAuto";

export const runtime = "nodejs";

// Aviso do Mercado Pago ("pagamento mudou"). Não confia no aviso: busca o pagamento
// na conta da academia e só dá baixa se ele estiver aprovado de verdade.
export async function POST(req: Request) {
  try {
    const url = new URL(req.url);
    const academia = url.searchParams.get("a") || "";
    const corpo = await req.json().catch(() => ({}));
    const id = corpo?.data?.id || url.searchParams.get("data.id") || (url.searchParams.get("topic") === "payment" ? url.searchParams.get("id") : null);
    if (!/^[0-9a-f-]{36}$/.test(academia) || !id) return NextResponse.json({ ok: true });
    const admin = clienteAdmin();
    const mp = await tokenDaAcademia(admin, academia);
    if (!mp) return NextResponse.json({ ok: true });
    const pg = await buscarPagamento(mp, id);
    await darBaixaSePago(admin, academia, pg);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true }); // o Mercado Pago tenta de novo se não for 200; a tela também confere
  }
}
