"use client";
import { useEffect, useMemo, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { MESES, dataBR } from "@/lib/util";

const MEDALHA: Record<string, string> = { ouro: "🥇", prata: "🥈", bronze: "🥉", participou: "🏅" };
type Marco = { data: string; icone: string; texto: string };

// Linha do tempo do aluno: presença por mês (barras), peso (linha) e os marcos
// (faixas e campeonatos) num gráfico só, mais a lista dos acontecimentos. Bom para mostrar aos pais.
export function LinhaDoTempo({ membroId, entrou, medidas, graduacoes }: { membroId: string; entrou?: string | null; medidas: any[]; graduacoes: any[] }) {
  const sb = supabaseNavegador();
  const [pres, setPres] = useState<Record<string, number>>({});
  const [camps, setCamps] = useState<any[]>([]);
  const [meses, setMeses] = useState(12);

  // últimos N meses (do mais antigo para o atual)
  const lista = useMemo(() => {
    const hoje = new Date();
    return Array.from({ length: meses }, (_, i) => {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() - (meses - 1 - i), 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    });
  }, [meses]);

  useEffect(() => {
    const desde = `${lista[0]}-01`;
    sb.from("presencas").select("aulas!inner(data)").eq("membro_id", membroId).gte("aulas.data", desde).limit(2000)
      .then(({ data }) => {
        const c: Record<string, number> = {};
        (data || []).forEach((p: any) => { const m = String(p.aulas?.data || "").slice(0, 7); if (m) c[m] = (c[m] || 0) + 1; });
        setPres(c);
      });
    sb.from("inscricoes_evento").select("resultado, categoria_peso, eventos!inner(titulo, inicio)").eq("membro_id", membroId)
      .then(({ data }) => setCamps((data || []).filter((x: any) => x.eventos?.inicio && x.resultado && x.resultado !== "nao_compareceu")));
  }, [membroId, lista]); // eslint-disable-line

  const pesoDoMes = (m: string) => {
    const doMes = medidas.filter((x) => String(x.data).slice(0, 7) === m && x.peso_kg);
    return doMes.length ? Number(doMes[doMes.length - 1].peso_kg) : null;
  };
  const marcos: Marco[] = useMemo(() => [
    ...(entrou ? [{ data: entrou, icone: "🏠", texto: "Entrou na academia" }] : []),
    ...graduacoes.filter((g) => g.data).map((g) => ({ data: String(g.data), icone: "🥋", texto: `Faixa ${g.faixa}${g.grau ? ` · ${g.grau}º grau` : ""}${g.modalidades?.nome ? ` (${g.modalidades.nome})` : ""}` })),
    ...camps.map((c) => ({ data: String(c.eventos.inicio).slice(0, 10), icone: MEDALHA[c.resultado] || "🏅", texto: `${c.resultado === "participou" ? "Participou do" : c.resultado === "ouro" ? "Ouro no" : c.resultado === "prata" ? "Prata no" : "Bronze no"} ${c.eventos.titulo}${c.categoria_peso ? ` · ${c.categoria_peso}` : ""}` })),
  ].sort((x, y) => y.data.localeCompare(x.data)), [graduacoes, camps, entrou]);

  // gráfico
  const W = 640, H = 200, PAD = 28, larg = (W - PAD * 2) / lista.length;
  const maxPres = Math.max(4, ...lista.map((m) => pres[m] || 0));
  const pesos = lista.map(pesoDoMes);
  const vals = pesos.filter((p): p is number => p !== null);
  const pMin = vals.length ? Math.min(...vals) - 1 : 0, pMax = vals.length ? Math.max(...vals) + 1 : 1;
  const yPeso = (p: number) => PAD + (H - PAD * 2) * (1 - (p - pMin) / Math.max(pMax - pMin, 0.1));
  const pontos = pesos.map((p, i) => (p === null ? null : `${PAD + larg * i + larg / 2},${yPeso(p)}`)).filter(Boolean).join(" ");
  const total = lista.reduce((s, m) => s + (pres[m] || 0), 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-suave"><b className="text-texto">{total}</b> treinos em {meses} meses{vals.length ? ` · peso de ${vals[0].toFixed(1)} para ${vals[vals.length - 1].toFixed(1)} kg` : ""}</span>
        <select className="campo w-auto py-1 text-sm" value={meses} onChange={(e) => setMeses(Number(e.target.value))} aria-label="Período">
          <option value={6}>6 meses</option><option value={12}>12 meses</option><option value={24}>24 meses</option>
        </select>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Presença por mês, peso e marcos">
        {lista.map((m, i) => {
          const n = pres[m] || 0, h = ((H - PAD * 2) * n) / maxPres, x = PAD + larg * i;
          const marcosMes = marcos.filter((k) => k.data.slice(0, 7) === m && k.icone !== "🏠");
          return (
            <g key={m}>
              <rect x={x + larg * 0.18} y={H - PAD - h} width={larg * 0.64} height={Math.max(h, 0)} rx={3} fill="var(--cor)" opacity={0.75}>
                <title>{`${MESES[Number(m.slice(5)) - 1]}/${m.slice(0, 4)}: ${n} treino(s)`}</title>
              </rect>
              {n > 0 && <text x={x + larg / 2} y={H - PAD - h - 3} textAnchor="middle" fontSize="10" fill="var(--color-suave)">{n}</text>}
              <text x={x + larg / 2} y={H - 10} textAnchor="middle" fontSize="10" fill="var(--color-suave)">{MESES[Number(m.slice(5)) - 1].slice(0, 3)}</text>
              {marcosMes.length > 0 && <text x={x + larg / 2} y={14} textAnchor="middle" fontSize="13"><title>{marcosMes.map((k) => k.texto).join(" · ")}</title>{marcosMes.slice(0, 2).map((k) => k.icone).join("")}</text>}
            </g>
          );
        })}
        {vals.length > 1 && <polyline points={pontos} fill="none" stroke="var(--color-alerta)" strokeWidth={2.5} strokeLinejoin="round" />}
        {pesos.map((p, i) => p === null ? null : (
          <circle key={i} cx={PAD + larg * i + larg / 2} cy={yPeso(p)} r={3.5} fill="var(--color-alerta)"><title>{`${p.toFixed(1)} kg`}</title></circle>
        ))}
      </svg>
      <p className="flex flex-wrap gap-3 text-xs text-suave">
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded" style={{ background: "var(--cor)" }} />treinos no mês</span>
        {vals.length > 0 && <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: "var(--color-alerta)" }} />peso</span>}
        <span>🥋 faixa · 🥇🥈🥉 campeonato</span>
      </p>
      {marcos.length > 0 && (
        <ol className="space-y-1.5 border-l-2 border-linha pl-4 text-sm">
          {marcos.slice(0, 12).map((k, i) => (
            <li key={i} className="relative"><span className="absolute -left-[1.6rem] top-0">{k.icone}</span><b>{dataBR(k.data)}</b> · {k.texto}</li>
          ))}
        </ol>
      )}
    </div>
  );
}
