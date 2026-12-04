"use client";
import { useMsg } from "@/lib/toast";
import { useEffect, useState } from "react";
import { comprimir } from "@/lib/imagem";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { MESES, abrirAnexo, dataBR, dinheiro, hojeISO, pctRepasse, primeiroNome } from "@/lib/util";

const FORMAS: Record<string, string> = { pix: "Pix", dinheiro: "Dinheiro", outro: "Outro" };
const arred = (n: number) => Math.round(n * 100) / 100;
const zap = (tel: string | null | undefined, texto: string) => {
  const n = String(tel || "").replace(/\D/g, "");
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
};

// Repasses do professor para a academia, o ano inteiro, mês a mês.
// Cada mês: quanto o professor recebeu, quanto repassa (X%), até quando, e o registro (com comprovante).
// Os meses do ano já aparecem todos; nada precisa ser "gerado".
export function Repasses({ equipe }: { equipe: any[] }) {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const a = ctx.academia;
  const diaRepasse = Number(a.repasse_dia || 10);
  const eu = ctx.membroId;
  const hoje = hojeISO();
  const [ano, setAno] = useState(Number(hoje.slice(0, 4)));
  const [cobs, setCobs] = useState<any[]>([]);
  const [lista, setLista] = useState<any[]>([]);
  const [prof, setProf] = useState<string>(ctx.admin ? "" : eu || "");
  const pct = pctRepasse(equipe.find((e) => e.id === prof), a);
  const [form, setForm] = useState<any>(null);
  const [msg, setMsg] = useMsg();

  async function carregar() {
    const [c, r] = await Promise.all([
      sb.from("cobrancas").select("competencia, status, valor, valor_pago, recebedor_id").eq("academia_id", a.id)
        .not("recebedor_id", "is", null).gte("competencia", `${ano}-01-01`).lte("competencia", `${ano}-12-01`),
      sb.from("repasses").select("*").eq("academia_id", a.id).gte("competencia", `${ano}-01-01`).lte("competencia", `${ano}-12-01`),
    ]);
    setCobs(c.data || []); setLista(r.data || []);
  }
  useEffect(() => { carregar(); }, [ano]); // eslint-disable-line

  // Professores que recebem: quem cobra alguma modalidade, quem tem mensalidade ou repasse no ano
  const profs = Array.from(new Set([
    ...cobs.map((c) => c.recebedor_id), ...lista.map((r) => r.professor_id),
    ...equipe.filter((e) => e.papel === "professor").map((e) => e.id),
  ].filter(Boolean))) as string[];
  useEffect(() => { if (ctx.admin && !prof && profs.length) setProf(profs[0]); }, [profs.length]); // eslint-disable-line

  const pessoa = (id: string) => equipe.find((e) => e.id === id);
  const recebido = (id: string, mes: number) => arred(cobs.filter((c) => c.recebedor_id === id && Number(c.competencia.slice(5, 7)) === mes && c.status === "paga")
    .reduce((s, c) => s + Number(c.valor_pago || c.valor), 0));
  const previsto = (id: string, mes: number) => arred(cobs.filter((c) => c.recebedor_id === id && Number(c.competencia.slice(5, 7)) === mes && c.status !== "cancelada" && c.status !== "isenta")
    .reduce((s, c) => s + Number(c.valor), 0));
  const devido = (id: string, mes: number) => arred((recebido(id, mes) * pctRepasse(equipe.find((e) => e.id === id), a)) / 100);
  const comp = (mes: number) => `${ano}-${String(mes).padStart(2, "0")}-01`;
  const vence = (mes: number) => { const d = new Date(ano, mes, diaRepasse); return d.toISOString().slice(0, 10); }; // dia X do mês seguinte
  const registro = (id: string, mes: number) => lista.find((r) => r.professor_id === id && r.competencia === comp(mes));

  async function salvar() {
    if (!eu || !form) return;
    let comprovante_url = form.comprovante_url || null;
    if (form.arquivo) {
      const arq: File = form.arquivo;
      const caminho = `${a.id}/repasses/${eu}-${ano}-${form.mes}-${Date.now()}.${arq.name.split(".").pop()}`;
      const up = await sb.storage.from("privado").upload(caminho, await comprimir(arq));
      if (up.error) return setMsg("Não foi possível enviar o comprovante: " + up.error.message);
      comprovante_url = "privado:" + caminho;
    }
    const valor = Number(String(form.valor || 0).replace(",", "."));
    const { error } = await sb.from("repasses").upsert({
      academia_id: a.id, professor_id: eu, competencia: comp(form.mes), recebido: recebido(eu, form.mes), valor,
      pago_em: form.pago_em || hoje, forma: form.forma || "pix", comprovante_url,
    }, { onConflict: "professor_id,competencia" });
    if (error) return setMsg(error.message);
    setMsg(`Repasse de ${MESES[form.mes - 1]} registrado. Avise a academia no WhatsApp para conferirem.`);
    setForm(null); carregar();
  }
  async function conferir(r: any) {
    const { error } = await sb.from("repasses").update({ confirmado_em: r.confirmado_em ? null : new Date().toISOString() }).eq("id", r.id);
    setMsg(error ? error.message : r.confirmado_em ? "Conferência desfeita." : "Repasse conferido ✓");
    carregar();
  }

  const alvo = ctx.admin ? prof : eu || "";
  const meses = Array.from({ length: 12 }, (_, i) => i + 1);
  const totalAno = meses.reduce((s, m) => ({ rec: s.rec + recebido(alvo, m), dev: s.dev + devido(alvo, m), rep: s.rep + Number(registro(alvo, m)?.valor || 0) }), { rec: 0, dev: 0, rep: 0 });
  const p = pessoa(alvo);

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl bg-painel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-bold">💸 Repasses de {ano}</h2>
          <div className="flex items-center gap-1">
            <button className="btn-sec px-3 py-1" onClick={() => setAno(ano - 1)} aria-label="Ano anterior">‹</button>
            <span className="numero px-2 font-bold">{ano}</span>
            <button className="btn-sec px-3 py-1" onClick={() => setAno(ano + 1)} aria-label="Próximo ano">›</button>
          </div>
        </div>
        <p className="text-sm text-suave">
          {pct ? <>O professor repassa <b>{String(pct).replace(".", ",")}%</b> do que recebeu no mês até o dia <b>{diaRepasse}</b> do mês seguinte.</> : "A porcentagem do repasse ainda não foi definida (Personalizar academia → Professores e as mensalidades)."}
        </p>
        {ctx.admin && (
          <div className="flex flex-wrap gap-2">
            {profs.map((id) => (
              <button key={id} className="chip" onClick={() => setProf(id)} style={prof === id ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>
                {primeiroNome(pessoa(id)?.perfis?.nome) || "Professor"}
              </button>
            ))}
            {!profs.length && <p className="text-sm text-suave">Nenhum professor cobra mensalidade ainda. Escolha quem cobra cada modalidade na aba “Pix e planos”.</p>}
          </div>
        )}
        {alvo && (
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-painel2 p-2"><p className="numero text-lg font-bold">{dinheiro(totalAno.rec)}</p><p className="text-xs text-suave">recebeu no ano</p></div>
            <div className="rounded-xl bg-painel2 p-2"><p className="numero text-lg font-bold">{dinheiro(totalAno.rep)}</p><p className="text-xs text-suave">repassou</p></div>
            <div className="rounded-xl bg-painel2 p-2"><p className="numero text-lg font-bold" style={{ color: totalAno.dev - totalAno.rep > 0.009 ? "var(--color-alerta)" : undefined }}>{dinheiro(Math.max(0, totalAno.dev - totalAno.rep))}</p><p className="text-xs text-suave">falta repassar</p></div>
          </div>
        )}
        {msg && <p className="text-sm" role="status">{msg}</p>}
      </section>

      {alvo && (
        <ul className="space-y-2">
          {meses.map((mes) => {
            const r = registro(alvo, mes);
            const rec = recebido(alvo, mes), dev = devido(alvo, mes), prev = previsto(alvo, mes);
            const fimMes = new Date(ano, mes, 0).toISOString().slice(0, 10);
            const futuro = comp(mes) > hoje;
            const andamento = !futuro && fimMes >= hoje;
            const atrasado = !r && !futuro && !andamento && vence(mes) < hoje && dev > 0;
            const status = r ? (r.confirmado_em ? ["✅", "Conferido pela academia"] : ["🕓", `Repassado em ${dataBR(r.pago_em)} · aguardando conferir`])
              : futuro ? ["📅", "Mês ainda não começou"] : andamento ? ["⏳", "Mês em andamento"]
              : dev > 0 ? [atrasado ? "⚠️" : "💸", `A repassar até ${dataBR(vence(mes))}`] : ["—", "Sem mensalidade recebida"];
            const nomeMes = MESES[mes - 1];
            const textoProf = `Oi! Repasse de ${nomeMes}/${ano}: ${dinheiro(r?.valor ?? dev)} (${String(pct).replace(".", ",")}% de ${dinheiro(rec)} recebidos)${r ? `, feito por ${FORMAS[r.forma] || r.forma} em ${dataBR(r.pago_em)}` : ""}. O comprovante está no app (Mensalidades → Repasses). 🥋`;
            const textoAdm = `Oi, ${primeiroNome(p?.perfis?.nome)}! Tudo bem? O repasse de ${nomeMes}/${ano} (${dinheiro(dev)}) venceu dia ${dataBR(vence(mes))}. Quando fizer, registra no app em Mensalidades → Repasses. Obrigado!`;
            return (
              <li key={mes} className={`rounded-2xl bg-painel p-3 ${futuro ? "opacity-60" : ""}`} style={{ borderLeft: `4px solid ${r?.confirmado_em ? "var(--color-ok)" : r ? "var(--color-alerta)" : atrasado ? "var(--color-erro)" : "var(--color-linha)"}` }}>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{nomeMes}</p>
                    <p className="text-sm text-suave">
                      Recebeu <b className="numero text-texto">{dinheiro(rec)}</b>{prev > rec ? ` de ${dinheiro(prev)}` : ""} · repasse <b className="numero text-texto">{dinheiro(r?.valor ?? dev)}</b>
                    </p>
                    <p className="text-sm">{status[0]} {status[1]}
                      {r?.comprovante_url && <> · <button className="underline" onClick={() => abrirAnexo(sb, r.comprovante_url)}>comprovante</button></>}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!ctx.admin && !futuro && !r?.confirmado_em && (
                      <button className={r ? "btn-sec text-sm" : "btn text-sm"} onClick={() => setForm({ mes, valor: r?.valor ?? (dev || ""), pago_em: r?.pago_em || hoje, forma: r?.forma || "pix", comprovante_url: r?.comprovante_url })}>{r ? "Corrigir" : "Registrar"}</button>
                    )}
                    {!ctx.admin && r && a.whatsapp && <a className="btn-sec text-sm" target="_blank" href={zap(a.whatsapp, textoProf)}>Avisar no WhatsApp</a>}
                    {ctx.admin && r && <button className={r.confirmado_em ? "btn-sec text-sm" : "btn text-sm"} onClick={() => conferir(r)}>{r.confirmado_em ? "Desfazer" : "Conferido ✓"}</button>}
                    {ctx.admin && atrasado && p?.perfis?.telefone && <a className="btn-sec text-sm" target="_blank" href={zap(p.perfis.telefone, textoAdm)}>Cobrar no WhatsApp</a>}
                  </div>
                </div>
                {form?.mes === mes && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-4">
                    <input className="campo" inputMode="decimal" placeholder="Valor" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} aria-label="Valor repassado" />
                    <input className="campo" type="date" value={form.pago_em || ""} onChange={(e) => setForm({ ...form, pago_em: e.target.value })} aria-label="Dia" />
                    <select className="campo" value={form.forma || "pix"} onChange={(e) => setForm({ ...form, forma: e.target.value })} aria-label="Forma">
                      {Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <label className="btn-sec cursor-pointer text-center text-sm">{form.arquivo ? "🧾 " + form.arquivo.name.slice(0, 18) : "🧾 Comprovante"}
                      <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setForm({ ...form, arquivo: e.target.files?.[0] })} />
                    </label>
                    <div className="flex gap-2 sm:col-span-4"><button className="btn text-sm" onClick={salvar}>Salvar repasse</button><button className="btn-sec text-sm" onClick={() => setForm(null)}>Cancelar</button></div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
