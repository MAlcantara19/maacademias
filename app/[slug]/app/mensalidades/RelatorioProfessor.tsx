"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { MESES, dataBR, dinheiro, hojeISO, pctRepasse, primeiroNome, whatsapp } from "@/lib/util";

const arred = (n: number) => Math.round(n * 100) / 100;

// Relatório do professor que cobra as próprias mensalidades: o ano mês a mês
// (recebido × repassado), quanto falta repassar, quem deve e quantos alunos.
export function RelatorioProfessor({ equipe }: { equipe: any[] }) {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const a = ctx.academia;
  const hoje = hojeISO();
  const base = `/${a.slug}/app`;
  const profs = equipe.filter((e) => e.papel === "professor");
  const [alvo, setAlvo] = useState<string>(ctx.admin ? profs[0]?.id || "" : ctx.membroId || "");
  const pct = pctRepasse(equipe.find((e) => e.id === alvo), a);
  const [ano, setAno] = useState(Number(hoje.slice(0, 4)));
  const [cobs, setCobs] = useState<any[]>([]);
  const [reps, setReps] = useState<any[]>([]);
  const [nomes, setNomes] = useState<Record<string, any>>({});
  const [alunos, setAlunos] = useState(0);

  useEffect(() => { if (ctx.admin && !alvo && profs[0]) setAlvo(profs[0].id); }, [profs.length]); // eslint-disable-line
  useEffect(() => {
    if (!alvo) return;
    (async () => {
      const [c, r, t, atr] = await Promise.all([
        sb.from("cobrancas_atualizadas").select("id, competencia, status, valor, valor_pago, membro_id").eq("academia_id", a.id).eq("recebedor_id", alvo)
          .gte("competencia", `${ano}-01-01`).lte("competencia", `${ano}-12-01`),
        sb.from("repasses").select("competencia, valor, confirmado_em").eq("academia_id", a.id).eq("professor_id", alvo).gte("competencia", `${ano}-01-01`).lte("competencia", `${ano}-12-01`),
        sb.from("turmas").select("id").eq("academia_id", a.id).eq("professor_id", alvo).eq("ativa", true),
        // quem deve (de qualquer ano)
        sb.from("cobrancas_atualizadas").select("id, competencia, vencimento, total_atualizado, membro_id, descricao").eq("academia_id", a.id).eq("recebedor_id", alvo).eq("status", "aberta").lt("vencimento", hoje),
      ]);
      setCobs([...(c.data || []).map((x: any) => ({ ...x, _ano: true })), ...(atr.data || []).map((x: any) => ({ ...x, status: "atrasada" }))]);
      setReps(r.data || []);
      const tids = (t.data || []).map((x: any) => x.id);
      if (tids.length) {
        const { count } = await sb.from("matriculas").select("membro_id", { count: "exact", head: true }).in("turma_id", tids).eq("status", "ativa");
        setAlunos(count || 0);
      } else setAlunos(0);
      const ids = Array.from(new Set((atr.data || []).map((x: any) => x.membro_id)));
      if (ids.length) {
        const { data } = await sb.from("membros").select("id, perfis(nome, apelido, telefone)").in("id", ids);
        setNomes(Object.fromEntries((data || []).map((m: any) => [m.id, m.perfis])));
      }
    })();
  }, [alvo, ano]); // eslint-disable-line

  const meses = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const comp = `${ano}-${String(i + 1).padStart(2, "0")}-01`;
    const doMes = cobs.filter((c) => c._ano && c.competencia === comp);
    const recebido = arred(doMes.filter((c) => c.status === "paga").reduce((s, c) => s + Number(c.valor_pago || c.valor), 0));
    const previsto = arred(doMes.filter((c) => c.status !== "isenta" && c.status !== "cancelada").reduce((s, c) => s + Number(c.valor), 0));
    const repassado = Number(reps.find((r) => r.competencia === comp)?.valor || 0);
    return { mes: i + 1, recebido, previsto, repassado, devido: arred((recebido * pct) / 100) };
  }), [cobs, reps, ano, pct]);
  const tot = meses.reduce((s, m) => ({ rec: s.rec + m.recebido, rep: s.rep + m.repassado, dev: s.dev + m.devido }), { rec: 0, rep: 0, dev: 0 });
  const devedores = useMemo(() => {
    const mapa = new Map<string, { id: string; total: number; meses: any[] }>();
    cobs.filter((c) => c.status === "atrasada").forEach((c) => {
      const d = mapa.get(c.membro_id) || { id: c.membro_id, total: 0, meses: [] };
      d.total += Number(c.total_atualizado || 0); d.meses.push(c); mapa.set(c.membro_id, d);
    });
    return Array.from(mapa.values()).sort((x, y) => y.total - x.total);
  }, [cobs]);
  const maior = Math.max(1, ...meses.map((m) => Math.max(m.previsto, m.recebido)));
  const nomeProf = equipe.find((e) => e.id === alvo)?.perfis?.nome;

  if (!alvo) return <p className="text-suave">Nenhum professor cobra mensalidade ainda.</p>;
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl bg-painel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-bold">📊 Relatório {ctx.admin ? `· ${primeiroNome(nomeProf)}` : "do professor"}</h2>
          <div className="flex items-center gap-1">
            <button className="btn-sec px-3 py-1" onClick={() => setAno(ano - 1)} aria-label="Ano anterior">‹</button>
            <span className="numero px-2 font-bold">{ano}</span>
            <button className="btn-sec px-3 py-1" onClick={() => setAno(ano + 1)} aria-label="Próximo ano">›</button>
          </div>
        </div>
        {ctx.admin && profs.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {profs.map((p) => <button key={p.id} className="chip" onClick={() => setAlvo(p.id)} style={alvo === p.id ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>{primeiroNome(p.perfis?.nome)}</button>)}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          <div className="rounded-xl bg-painel2 p-2"><p className="numero text-xl font-bold">{dinheiro(tot.rec)}</p><p className="text-xs text-suave">recebeu no ano</p></div>
          <div className="rounded-xl bg-painel2 p-2"><p className="numero text-xl font-bold">{dinheiro(tot.rep)}</p><p className="text-xs text-suave">repassou ({String(pct).replace(".", ",")}%)</p></div>
          <div className="rounded-xl bg-painel2 p-2"><p className="numero text-xl font-bold" style={{ color: tot.dev - tot.rep > 0.009 ? "var(--color-alerta)" : undefined }}>{dinheiro(Math.max(0, tot.dev - tot.rep))}</p><p className="text-xs text-suave">falta repassar</p></div>
          <div className="rounded-xl bg-painel2 p-2"><p className="numero text-xl font-bold">{alunos}</p><p className="text-xs text-suave">alunos nas turmas</p></div>
        </div>
        {/* gráfico: recebido × previsto, com o repasse */}
        <div className="flex h-40 items-end gap-1.5" aria-label="Recebido por mês">
          {meses.map((m) => (
            <div key={m.mes} className="flex h-full flex-1 flex-col items-center justify-end gap-0.5" title={`${MESES[m.mes - 1]}: recebeu ${dinheiro(m.recebido)} de ${dinheiro(m.previsto)} · repassou ${dinheiro(m.repassado)}`}>
              <div className="relative w-full rounded-t-md" style={{ height: `${(100 * m.previsto) / maior}%`, background: "var(--color-painel2)" }}>
                <div className="absolute inset-x-0 bottom-0 rounded-t-md" style={{ height: m.previsto ? `${(100 * m.recebido) / m.previsto}%` : 0, background: "var(--color-ok)" }} />
                {m.repassado > 0 && <div className="absolute inset-x-1 bottom-0 rounded-t-sm" style={{ height: `${(100 * m.repassado) / Math.max(m.previsto, 1)}%`, background: "var(--cor)", opacity: 0.85 }} />}
              </div>
              <span className="text-[10px] text-suave">{MESES[m.mes - 1].slice(0, 3)}</span>
            </div>
          ))}
        </div>
        <p className="flex flex-wrap gap-3 text-xs text-suave">
          <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded" style={{ background: "var(--color-ok)" }} />recebido</span>
          <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded" style={{ background: "var(--color-painel2)" }} />previsto</span>
          <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded" style={{ background: "var(--cor)" }} />repassado</span>
        </p>
      </section>

      <section className="rounded-2xl bg-painel p-4">
        <h3 className="mb-2 text-xl font-bold">Quem deve ({devedores.length})</h3>
        {!devedores.length ? <p className="text-sm text-suave">Ninguém em atraso. 🎉</p> : (
          <ul className="space-y-1.5">
            {devedores.map((d) => {
              const p = nomes[d.id];
              const nome = p?.apelido || p?.nome || "Aluno";
              const z = whatsapp(p?.telefone, `Oi, ${primeiroNome(nome)}! Tudo bem? Consta em aberto: ${d.meses.map((c: any) => `${MESES[Number(c.competencia.slice(5, 7)) - 1]}${c.descricao ? ` (${c.descricao})` : ""}, venc. ${dataBR(c.vencimento)}`).join("; ")}. Total: ${dinheiro(d.total)}. Dá para pagar pelo app. 🥋`);
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-painel2 p-2">
                  <Link href={`${base}/alunos/${d.id}`} className="min-w-0 flex-1 truncate font-semibold">{nome}</Link>
                  <span className="text-xs text-suave">{d.meses.length} mês(es)</span>
                  <span className="numero font-bold text-erro">{dinheiro(d.total)}</span>
                  {z && <a className="btn-sec px-3 py-1 text-sm" target="_blank" href={z}>Cobrar</a>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
