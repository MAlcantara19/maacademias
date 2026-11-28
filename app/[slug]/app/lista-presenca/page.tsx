"use client";
import { useEffect, useMemo, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { MESES, dataBR, hojeISO } from "@/lib/util";
import { minhasTurmas } from "@/lib/turmas";
import { AbasChamada } from "@/components/AbasChamada";

const VERDE = "var(--color-ok)", VERMELHO = "var(--color-erro)", AMARELO = "var(--color-alerta)";
const fundo = (cor: string, pct = 22) => `color-mix(in srgb, ${cor} ${pct}%, transparent)`;
const corDaFrequencia = (p: number) => (p >= 75 ? VERDE : p >= 50 ? AMARELO : VERMELHO);
const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

// Lista de presença: o mês (alunos × dias, verde = veio, vermelho = faltou)
// ou uma aula (quem veio e quem faltou). Também imprime em branco para chamada no papel.
export default function ListaPresenca() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const [turmas, setTurmas] = useState<any[]>([]);
  const [turmaId, setTurmaId] = useState("");
  const [mes, setMes] = useState(hojeISO().slice(0, 7));
  const [visao, setVisao] = useState<"mes" | "aula">("mes");
  const [emBranco, setEmBranco] = useState(false);
  const [alunos, setAlunos] = useState<any[]>([]);
  const [dias, setDias] = useState<string[]>([]);
  const [comAula, setComAula] = useState<Set<string>>(new Set());
  const [pres, setPres] = useState<Set<string>>(new Set());
  const [dia, setDia] = useState("");
  // prestação de contas (projeto social): coluna de assinatura e campos para o professor e a coordenação assinarem
  const [assinatura, setAssinatura] = useState(ctx.academia.tipo === "projeto_social");

  useEffect(() => {
    sb.from("turmas").select("id, nome, professor_id, horarios(dia_semana)").eq("academia_id", ctx.academia.id).eq("ativa", true).order("nome")
      .then(({ data }) => { const l = minhasTurmas(ctx, data || []); setTurmas(l); if (l[0]) setTurmaId(l[0].id); });
  }, []); // eslint-disable-line

  useEffect(() => {
    if (!turmaId) return;
    (async () => {
      const turma = turmas.find((t) => t.id === turmaId);
      const [a, m] = mes.split("-").map(Number);
      const total = new Date(a, m, 0).getDate();
      const dows = new Set((turma?.horarios || []).map((h: any) => h.dia_semana));
      const ds = Array.from({ length: total }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`)
        .filter((d) => !dows.size || dows.has(new Date(d + "T12:00:00").getDay()));
      setDias(ds);
      const { data: mats } = await sb.from("matriculas").select("membro_id, desde, ate").eq("turma_id", turmaId).neq("status", "encerrada");
      const ids = (mats || []).map((x: any) => x.membro_id);
      const desde = new Map((mats || []).map((x: any) => [x.membro_id, x.desde]));
      const { data: nomes } = ids.length ? await sb.from("painel_alunos").select("membro_id, nome, apelido, foto_url").in("membro_id", ids).order("nome") : { data: [] as any[] };
      setAlunos((nomes || []).map((n: any) => ({ ...n, desde: desde.get(n.membro_id) })));
      const { data: aulas } = await sb.from("aulas").select("id, data, status").eq("turma_id", turmaId).gte("data", `${mes}-01`).lte("data", `${mes}-${total}`);
      const validas = (aulas || []).filter((x: any) => x.status !== "cancelada");
      const mapa = new Map(validas.map((x: any) => [x.id, x.data]));
      const feitas = new Set<string>(validas.map((x: any) => x.data));
      setComAula(feitas);
      const { data: p } = mapa.size ? await sb.from("presencas").select("aula_id, membro_id").in("aula_id", Array.from(mapa.keys())) : { data: [] as any[] };
      setPres(new Set((p || []).map((x: any) => x.membro_id + "|" + mapa.get(x.aula_id))));
      const ultimas = Array.from(feitas).sort();
      setDia(ultimas[ultimas.length - 1] || "");
    })();
  }, [turmaId, mes, turmas]); // eslint-disable-line

  const turma = turmas.find((t) => t.id === turmaId);
  const [a, m] = mes.split("-").map(Number);
  const nomeDe = (al: any) => al.apelido || al.nome;
  // situação de um aluno num dia: veio, faltou ou não conta (sem aula / antes de entrar)
  const situ = (al: any, d: string): "veio" | "faltou" | "" => {
    if (pres.has(al.membro_id + "|" + d)) return "veio";
    if (!comAula.has(d) || (al.desde && d < al.desde)) return "";
    return "faltou";
  };
  const resumo = useMemo(() => alunos.map((al) => {
    const conta = dias.filter((d) => situ(al, d) !== "");
    const veio = conta.filter((d) => situ(al, d) === "veio").length;
    return { al, veio, aulas: conta.length, pct: conta.length ? Math.round((100 * veio) / conta.length) : 0 };
  }), [alunos, dias, pres, comAula]); // eslint-disable-line
  const geral = resumo.reduce((s, r) => ({ v: s.v + r.veio, t: s.t + r.aulas }), { v: 0, t: 0 });
  const diasFeitos = dias.filter((d) => comAula.has(d));

  return (
    <div className="space-y-4">
      <div className="nao-imprimir flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-extrabold">Lista de presença</h1>
        <button className="btn" onClick={() => window.print()}>📄 Baixar PDF / Imprimir</button>
      </div>
      <AbasChamada atual="lista" />
      <div className="nao-imprimir flex flex-wrap items-center gap-2">
        <select className="campo w-auto" value={turmaId} onChange={(e) => setTurmaId(e.target.value)} aria-label="Turma">
          {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
        <input type="month" className="campo w-auto" value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mês" />
        <div className="flex gap-1 rounded-xl bg-painel p-1">
          {([["mes", "📅 Mês inteiro"], ["aula", "📋 Por aula"]] as const).map(([k, v]) => (
            <button key={k} className="rounded-lg px-3 py-1.5 text-sm font-semibold" onClick={() => setVisao(k)}
              style={visao === k ? { background: "var(--cor)", color: "#fff" } : {}}>{v}</button>
          ))}
        </div>
        {visao === "mes" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={emBranco} onChange={(e) => setEmBranco(e.target.checked)} /> Em branco (para o papel)</label>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={assinatura} onChange={(e) => setAssinatura(e.target.checked)} /> ✍️ Com assinatura</label>
      </div>
      <style>{`@media print { @page { size: A4 landscape; margin: 10mm; } .cor-impressa { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>

      {/* Resumo */}
      {!emBranco && alunos.length > 0 && (
        <div className="nao-imprimir grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-painel p-3"><p className="numero text-3xl font-bold">{diasFeitos.length}</p><p className="text-xs text-suave">aulas no mês</p></div>
          <div className="rounded-2xl bg-painel p-3"><p className="numero text-3xl font-bold" style={{ color: corDaFrequencia(geral.t ? (100 * geral.v) / geral.t : 0) }}>{geral.t ? Math.round((100 * geral.v) / geral.t) : 0}%</p><p className="text-xs text-suave">de presença</p></div>
          <div className="rounded-2xl bg-painel p-3"><p className="numero text-3xl font-bold">{alunos.length}</p><p className="text-xs text-suave">alunos na turma</p></div>
        </div>
      )}

      {visao === "mes" ? (
        <div className="imprimir-claro cor-impressa overflow-x-auto rounded-2xl bg-painel p-3">
          <p className="mb-2 font-bold">{ctx.academia.nome} · {turma?.nome} · {MESES[m - 1]} de {a}</p>
          {!emBranco && (
            <p className="nao-imprimir mb-2 flex flex-wrap gap-3 text-xs">
              <span><span className="mr-1 inline-block h-3 w-3 rounded" style={{ background: VERDE }} />veio</span>
              <span><span className="mr-1 inline-block h-3 w-3 rounded" style={{ background: VERMELHO }} />faltou</span>
              <span className="text-suave">· sem aula ou antes de entrar na turma</span>
            </p>
          )}
          <table className="w-full border-separate text-sm" style={{ borderSpacing: 3 }}>
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-painel p-1 text-left">Aluno</th>
                {dias.map((d) => (
                  <th key={d} className="numero w-8 p-0.5 text-center leading-tight">
                    <span className="block text-[10px] font-normal text-suave">{DIAS_SEMANA[new Date(d + "T12:00:00").getDay()]}</span>{Number(d.slice(8))}
                  </th>
                ))}
                {!emBranco && <th className="p-1 text-center">Presença</th>}
                {assinatura && <th className="w-40 p-1 text-left">Assinatura</th>}
              </tr>
            </thead>
            <tbody>
              {resumo.map(({ al, veio, aulas, pct }) => (
                <tr key={al.membro_id}>
                  <td className="sticky left-0 z-10 whitespace-nowrap rounded-lg bg-painel p-1 font-semibold"
                    style={!emBranco && aulas ? { color: corDaFrequencia(pct) } : {}}>{al.nome}</td>
                  {dias.map((d) => {
                    const s = emBranco ? "" : situ(al, d);
                    return (
                      <td key={d} className="h-8 rounded-md text-center font-bold"
                        style={s === "veio" ? { background: VERDE, color: "#fff" } : s === "faltou" ? { background: fundo(VERMELHO, 30), color: VERMELHO } : { background: emBranco ? "transparent" : "var(--color-painel2)", border: emBranco ? "1px solid var(--color-linha)" : undefined }}>
                        {s === "veio" ? "✓" : s === "faltou" ? "✗" : ""}
                      </td>
                    );
                  })}
                  {!emBranco && (
                    <td className="whitespace-nowrap rounded-lg px-2 text-center text-xs font-bold" style={{ background: fundo(corDaFrequencia(pct)), color: corDaFrequencia(pct) }}>
                      {veio}/{aulas} · {pct}%
                    </td>
                  )}
                  {assinatura && <td className="border-b border-linha" />}
                </tr>
              ))}
              {emBranco && Array.from({ length: 5 }).map((_, i) => (
                <tr key={"b" + i}><td className="h-8 border border-linha p-1">&nbsp;</td>{dias.map((d) => <td key={d} className="border border-linha" />)}</tr>
              ))}
            </tbody>
          </table>
          {!alunos.length && <p className="p-3 text-suave">Nenhum aluno nesta turma.</p>}
          {assinatura ? <Assinaturas cidade={ctx.academia.cidade} /> : <p className="mt-3 hidden text-sm print:block">Professor(a): ____________________________</p>}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="nao-imprimir flex flex-wrap gap-2">
            {diasFeitos.map((d) => (
              <button key={d} className="chip py-1.5" onClick={() => setDia(d)}
                style={dia === d ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>
                {DIAS_SEMANA[new Date(d + "T12:00:00").getDay()]} {Number(d.slice(8))}
              </button>
            ))}
            {!diasFeitos.length && <p className="text-suave">Nenhuma aula registrada neste mês.</p>}
          </div>
          {dia && (() => {
            const lista = alunos.filter((al) => situ(al, dia) !== "");
            const vieram = lista.filter((al) => situ(al, dia) === "veio"), faltaram = lista.filter((al) => situ(al, dia) === "faltou");
            const Pessoa = ({ al, cor, sinal }: { al: any; cor: string; sinal: string }) => (
              <li className="flex items-center gap-2 rounded-xl p-2 font-semibold" style={{ background: fundo(cor), color: cor }}>
                {al.foto_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={al.foto_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                  : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-painel2">🥋</span>}
                <span className="min-w-0 flex-1 truncate">{nomeDe(al)}</span>
                <span className="text-lg">{sinal}</span>
              </li>
            );
            return (
              <div className="imprimir-claro cor-impressa space-y-3 rounded-2xl bg-painel p-4">
                <p className="font-bold">{turma?.nome} · {dataBR(dia)} · <span style={{ color: VERDE }}>{vieram.length} presentes</span> · <span style={{ color: VERMELHO }}>{faltaram.length} faltas</span></p>
                {assinatura ? (
                  <table className="w-full border-collapse text-sm">
                    <thead><tr className="text-left"><th className="w-8 border-b border-linha p-1">Nº</th><th className="border-b border-linha p-1">Aluno</th><th className="w-24 border-b border-linha p-1 text-center">Presença</th><th className="w-56 border-b border-linha p-1">Assinatura</th></tr></thead>
                    <tbody>
                      {lista.map((al, i) => {
                        const veio = situ(al, dia) === "veio";
                        return (
                          <tr key={al.membro_id}>
                            <td className="numero border-b border-linha p-1.5">{i + 1}</td>
                            <td className="border-b border-linha p-1.5 font-semibold">{al.nome}</td>
                            <td className="border-b border-linha p-1.5 text-center font-bold" style={{ color: veio ? VERDE : VERMELHO }}>{veio ? "✓ Presente" : "✗ Falta"}</td>
                            <td className="h-9 border-b border-linha" />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><p className="mb-2 font-semibold" style={{ color: VERDE }}>✅ Presentes</p><ul className="space-y-1.5">{vieram.map((al) => <Pessoa key={al.membro_id} al={al} cor={VERDE} sinal="✓" />)}</ul></div>
                  <div><p className="mb-2 font-semibold" style={{ color: VERMELHO }}>❌ Faltaram</p><ul className="space-y-1.5">{faltaram.map((al) => <Pessoa key={al.membro_id} al={al} cor={VERMELHO} sinal="✗" />)}</ul></div>
                </div>
                )}
                {assinatura && <Assinaturas cidade={ctx.academia.cidade} data={dia} />}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}

// Rodapé para prestação de contas: local, data e assinaturas
function Assinaturas({ cidade, data }: { cidade?: string; data?: string }) {
  return (
    <div className="mt-6 space-y-8 text-sm">
      <p>{cidade || "________________"}, {data ? dataBR(data) : "____/____/______"}</p>
      <div className="grid gap-10 sm:grid-cols-2">
        <p className="border-t border-current pt-1 text-center">Professor(a) responsável</p>
        <p className="border-t border-current pt-1 text-center">Coordenação / responsável pelo projeto</p>
      </div>
    </div>
  );
}
