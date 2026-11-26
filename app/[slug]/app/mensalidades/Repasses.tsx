"use client";
import { useEffect, useState } from "react";
import { comprimir } from "@/lib/imagem";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { MESES, abrirAnexo, dataBR, dinheiro, hojeISO } from "@/lib/util";

const FORMAS: Record<string, string> = { pix: "Pix", dinheiro: "Dinheiro", outro: "Outro" };
const arred = (n: number) => Math.round(n * 100) / 100;

// Quando cada professor recebe as mensalidades dele: quanto ele recebeu no mês,
// quanto repassa para a academia (X%) e o registro do repasse, com comprovante.
export function Repasses({ mes, cobrancas, equipe }: { mes: string; cobrancas: any[]; equipe: any[] }) {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const a = ctx.academia;
  const pct = Number(a.repasse_pct || 0);
  const eu = ctx.membroId;
  const competencia = mes + "-01";
  const nomeMes = MESES[Number(mes.slice(5, 7)) - 1];
  const [lista, setLista] = useState<any[]>([]);
  const [form, setForm] = useState<any>(null);
  const [msg, setMsg] = useState("");

  async function carregar() {
    const { data } = await sb.from("repasses").select("*").eq("academia_id", a.id).eq("competencia", competencia);
    setLista(data || []);
  }
  useEffect(() => { carregar(); }, [mes]); // eslint-disable-line

  const recebidoPor = (id: string) => arred(cobrancas.filter((c) => c.recebedor_id === id && c.status === "paga").reduce((s, c) => s + Number(c.valor_pago || c.valor), 0));
  const devido = (id: string) => arred((recebidoPor(id) * pct) / 100);
  const nome = (id: string) => equipe.find((e) => e.id === id)?.perfis?.nome || "Professor";

  async function salvar() {
    if (!eu || !form) return;
    let comprovante_url = form.comprovante_url || null;
    if (form.arquivo) {
      const arq: File = form.arquivo;
      const caminho = `${a.id}/repasses/${eu}-${mes}-${Date.now()}.${arq.name.split(".").pop()}`;
      const up = await sb.storage.from("privado").upload(caminho, await comprimir(arq));
      if (up.error) return setMsg("Não foi possível enviar o comprovante: " + up.error.message);
      comprovante_url = "privado:" + caminho;
    }
    const { error } = await sb.from("repasses").upsert({
      academia_id: a.id, professor_id: eu, competencia, recebido: recebidoPor(eu), valor: Number(form.valor || 0),
      pago_em: form.pago_em || hojeISO(), forma: form.forma || "pix", comprovante_url,
    }, { onConflict: "professor_id,competencia" });
    setMsg(error ? error.message : "Repasse registrado. A academia recebe o aviso.");
    setForm(null); carregar();
  }
  async function conferir(r: any) {
    const { error } = await sb.from("repasses").update({ confirmado_em: r.confirmado_em ? null : new Date().toISOString() }).eq("id", r.id);
    setMsg(error ? error.message : r.confirmado_em ? "Conferência desfeita." : "Repasse conferido.");
    carregar();
  }

  // Professores que recebem (têm mensalidade no mês ou já registraram repasse)
  const profs = Array.from(new Set([
    ...cobrancas.map((c) => c.recebedor_id).filter(Boolean),
    ...lista.map((r) => r.professor_id),
  ])) as string[];
  const meu = lista.find((r) => r.professor_id === eu);
  const souRecebedor = !!eu && (profs.includes(eu) || (!ctx.admin && ctx.equipe));

  return (
    <section className="space-y-3 rounded-2xl bg-painel p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-2xl font-bold">💸 Repasse para a academia</h2>
        <span className="text-sm text-suave">{pct ? `${String(pct).replace(".", ",")}% do que cada professor recebe` : "porcentagem não definida"}</span>
      </div>
      {!pct && ctx.admin && <p className="text-sm text-suave">Defina a porcentagem em Personalizar academia → Professores e as mensalidades.</p>}
      {msg && <p className="text-sm" role="status">{msg}</p>}

      {/* O professor: o meu repasse do mês */}
      {souRecebedor && (
        <div className="space-y-2 rounded-xl bg-painel2 p-3">
          <p>Em {nomeMes} você recebeu <b className="numero">{dinheiro(recebidoPor(eu!))}</b>{pct ? <> · repasse de {String(pct).replace(".", ",")}%: <b className="numero">{dinheiro(devido(eu!))}</b></> : null}</p>
          {meu && !form && (
            <p className="text-sm">
              {meu.confirmado_em ? "✅" : "🕓"} Repassou <b>{dinheiro(meu.valor)}</b> em {dataBR(meu.pago_em)} ({FORMAS[meu.forma] || meu.forma})
              {meu.comprovante_url && <> · <button className="underline" onClick={() => abrirAnexo(sb, meu.comprovante_url)}>comprovante</button></>}
              {meu.confirmado_em ? " · conferido pela academia" : " · aguardando a academia conferir"}
              {!meu.confirmado_em && <> · <button className="text-suave underline" onClick={() => setForm({ ...meu })}>corrigir</button></>}
            </p>
          )}
          {!meu && !form && <button className="btn text-sm" onClick={() => setForm({ valor: devido(eu!) || "", pago_em: hojeISO(), forma: "pix" })}>Registrar o repasse de {nomeMes}</button>}
          {form && (
            <div className="grid gap-2 sm:grid-cols-4">
              <input className="campo" type="number" step="0.01" placeholder="Valor" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} aria-label="Valor repassado" />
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
        </div>
      )}

      {/* A academia: todos os professores */}
      {ctx.admin && (
        profs.length ? (
          <ul className="space-y-2">
            {profs.map((id) => {
              const r = lista.find((x) => x.professor_id === id);
              return (
                <li key={id} className="flex flex-wrap items-center gap-2 rounded-xl bg-painel2 p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{nome(id)}</p>
                    <p className="text-suave">Recebeu {dinheiro(recebidoPor(id))} · repasse previsto {dinheiro(devido(id))}</p>
                    {r ? (
                      <p>{r.confirmado_em ? "✅" : "🕓"} Repassou <b>{dinheiro(r.valor)}</b> em {dataBR(r.pago_em)}
                        {r.comprovante_url && <> · <button className="underline" onClick={() => abrirAnexo(sb, r.comprovante_url)}>comprovante</button></>}
                      </p>
                    ) : <p className="text-alerta">Ainda não registrou o repasse de {nomeMes}.</p>}
                  </div>
                  {r && <button className={r.confirmado_em ? "btn-sec text-sm" : "btn text-sm"} onClick={() => conferir(r)}>{r.confirmado_em ? "Desfazer" : "Conferido ✓"}</button>}
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-suave">Nenhum professor recebeu mensalidade em {nomeMes} ainda.</p>
      )}
    </section>
  );
}
