import { NextResponse } from "next/server";
import { API_MP, clienteAdmin, clienteDoUsuario, tokenDaAcademia } from "@/lib/pixAuto";

export const runtime = "nodejs";

// Gera o Pix da mensalidade no Mercado Pago da academia (o pagamento dá baixa sozinho)
export async function POST(req: Request) {
  try {
    const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
    const { cobranca_id } = await req.json().catch(() => ({}));
    if (!token || !cobranca_id) return NextResponse.json({ erro: "Pedido incompleto." }, { status: 400 });

    // só quem pode ver a mensalidade (o aluno, o responsável ou a equipe) gera o Pix
    const usuario = clienteDoUsuario(token);
    const [{ data: c }, { data: u }] = await Promise.all([
      usuario.from("cobrancas_atualizadas").select("id, academia_id, status, total_atualizado, competencia, descricao, recebedor_id").eq("id", cobranca_id).maybeSingle(),
      usuario.auth.getUser(token),
    ]);
    if (!c) return NextResponse.json({ erro: "Mensalidade não encontrada." }, { status: 404 });
    if (c.status !== "aberta") return NextResponse.json({ erro: "Esta mensalidade não está em aberto." }, { status: 400 });
    if (c.recebedor_id) return NextResponse.json({ erro: "O Pix automático vale só para as mensalidades da academia." }, { status: 400 });

    const admin = clienteAdmin();
    const mp = await tokenDaAcademia(admin, c.academia_id);
    if (!mp) return NextResponse.json({ erro: "A academia não ligou o Pix automático." }, { status: 400 });

    const valor = Math.round(Number(c.total_atualizado) * 100) / 100;
    // reaproveita o Pix ainda válido do mesmo valor
    const { data: atual } = await admin.from("cobrancas").select("pix_id, pix_copia, pix_expira").eq("id", c.id).maybeSingle();
    if (atual?.pix_id && atual.pix_copia && atual.pix_expira && new Date(atual.pix_expira).getTime() > Date.now() + 10 * 60000) {
      const pg = await fetch(`${API_MP}/${atual.pix_id}`, { headers: { Authorization: `Bearer ${mp}` } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (pg && pg.status === "pending" && Number(pg.transaction_amount) === valor) {
        return NextResponse.json({ copia: atual.pix_copia, expira: atual.pix_expira, id: atual.pix_id });
      }
    }

    const origem = new URL(req.url).origin;
    const expira = new Date(Date.now() + 24 * 3600 * 1000);
    const [ano, mes] = String(c.competencia).split("-");
    const r = await fetch(API_MP, {
      method: "POST",
      headers: { Authorization: `Bearer ${mp}`, "Content-Type": "application/json", "X-Idempotency-Key": `${c.id}-${valor}-${new Date().toISOString().slice(0, 13)}` },
      body: JSON.stringify({
        transaction_amount: valor,
        description: `Mensalidade ${mes}/${ano}${c.descricao ? ` - ${c.descricao}` : ""}`.slice(0, 120),
        payment_method_id: "pix",
        payer: { email: u?.user?.email || "pagamento@maacademias.app" },
        external_reference: c.id,
        notification_url: `${origem}/api/pix/webhook?a=${c.academia_id}`,
        date_of_expiration: expira.toISOString().replace("Z", "-00:00"),
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const motivo = j?.message || j?.cause?.[0]?.description || `Mercado Pago respondeu ${r.status}`;
      return NextResponse.json({ erro: /unauthorized|invalid.*token|401/i.test(String(motivo) + r.status) ? "O token do Mercado Pago da academia não está valendo. Avise a academia." : motivo }, { status: 400 });
    }
    const copia = j?.point_of_interaction?.transaction_data?.qr_code;
    if (!copia) return NextResponse.json({ erro: "O Mercado Pago não devolveu o Pix. Confira se a conta tem chave Pix cadastrada." }, { status: 400 });
    await admin.from("cobrancas").update({ pix_id: String(j.id), pix_copia: copia, pix_expira: expira.toISOString() }).eq("id", c.id);
    return NextResponse.json({ copia, expira: expira.toISOString(), id: String(j.id) });
  } catch (e: any) {
    return NextResponse.json({ erro: String(e?.message || e) }, { status: 500 });
  }
}
