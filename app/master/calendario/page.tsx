"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { DIAS_CURTOS, MESES, dataHoraBR } from "@/lib/util";

const ICONE: Record<string, string> = { campeonato: "🥇", prova: "🎓", evento: "🎉", feriado: "🏖️", outro: "📅" };

// Calendário de todas as academias, qualquer mês (passado ou futuro)
export default function CalendarioMaster() {
  const sb = supabaseNavegador();
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth());
  const [lista, setLista] = useState<any[]>([]);
  const [filtro, setFiltro] = useState("");
  const [modo, setModo] = useState<"lista" | "mes">("lista");
  const [dia, setDia] = useState<number | null>(null);
  useEffect(() => { try { const m = localStorage.getItem("ma_master_cal"); if (m === "mes" || m === "lista") setModo(m); } catch {} }, []);
  const trocarModo = (m: "lista" | "mes") => { setModo(m); setDia(null); try { localStorage.setItem("ma_master_cal", m); } catch {} };

  useEffect(() => {
    const de = new Date(Date.UTC(ano, mes, 1)).toISOString().slice(0, 10);
    const ate = new Date(Date.UTC(ano, mes + 1, 0)).toISOString().slice(0, 10);
    sb.rpc("calendario_master_periodo", { p_de: de, p_ate: ate }).then(({ data }) => setLista(data || []));
  }, [ano, mes]); // eslint-disable-line

  const mudar = (n: number) => { const d = new Date(ano, mes + n, 1); setAno(d.getFullYear()); setMes(d.getMonth()); setDia(null); };
  const diaDe = (iso: string) => Number(new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", timeZone: "America/Sao_Paulo" }));
  const academias = Array.from(new Set(lista.map((e) => e.academia)));
  const doFiltro = lista.filter((e) => !filtro || e.academia === filtro);
  const mostrados = doFiltro.filter((e) => dia == null || diaDe(e.inicio) === dia);
  // grade do mês: começa no domingo
  const primeiro = new Date(ano, mes, 1).getDay(), total = new Date(ano, mes + 1, 0).getDate();
  const casas: (number | null)[] = [...Array(primeiro).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  const hojeDia = hoje.getFullYear() === ano && hoje.getMonth() === mes ? hoje.getDate() : null;

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-5 pb-16 pt-6">
      <Link href="/master" className="text-sm text-suave">← Painel master</Link>
      <h1 className="text-4xl font-extrabold">Calendário de todas as academias</h1>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-sec px-3" onClick={() => mudar(-1)} aria-label="Mês anterior">‹</button>
        <h2 className="min-w-44 text-center text-2xl font-bold">{MESES[mes]} {ano}</h2>
        <button className="btn-sec px-3" onClick={() => mudar(1)} aria-label="Próximo mês">›</button>
        <select className="campo ml-auto w-auto" value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Academia">
          <option value="">Todas ({lista.length})</option>
          {academias.map((a) => <option key={a}>{a}</option>)}
        </select>
        <div className="flex rounded-xl bg-painel p-1 text-sm" role="tablist" aria-label="Ver como">
          {(["lista", "mes"] as const).map((m) => (
            <button key={m} role="tab" aria-selected={modo === m} onClick={() => trocarModo(m)} className={`rounded-lg px-3 py-1.5 font-semibold ${modo === m ? "bg-painel2 shadow" : "text-suave"}`}>{m === "lista" ? "☰ Lista" : "▦ Mês"}</button>
          ))}
        </div>
      </div>
      {modo === "mes" && (
        <div className="rounded-2xl bg-painel p-2">
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-suave">{DIAS_CURTOS.map((d) => <span key={d} className="py-1">{d}</span>)}</div>
          <div className="grid grid-cols-7 gap-1">
            {casas.map((d, i) => {
              if (d == null) return <span key={i} />;
              const evs = doFiltro.filter((e) => diaDe(e.inicio) === d);
              return (
                <button key={i} onClick={() => setDia(dia === d ? null : d)}
                  className={`flex min-h-16 flex-col items-start rounded-xl p-1 text-left text-xs ${dia === d ? "ring-2 ring-[var(--cor,#7c3aed)]" : ""} ${evs.length ? "bg-painel2" : "bg-painel2/40"}`}>
                  <span className={`numero font-bold ${hojeDia === d ? "rounded-full bg-[var(--cor,#7c3aed)] px-1.5 text-white" : ""}`}>{d}</span>
                  {evs.slice(0, 2).map((e, k) => <span key={k} className="w-full truncate">{ICONE[e.tipo] || "📅"} {e.titulo}</span>)}
                  {evs.length > 2 && <span className="text-suave">+{evs.length - 2}</span>}
                </button>
              );
            })}
          </div>
          <p className="mt-2 px-1 text-xs text-suave">{dia ? <>Mostrando o dia {dia}. <button className="underline" onClick={() => setDia(null)}>Ver o mês todo</button></> : "Toque num dia para ver os eventos dele."}</p>
        </div>
      )}
      <ul className="space-y-2">
        {mostrados.map((e, i) => (
          <li key={i} className="flex gap-3 rounded-2xl bg-painel p-4">
            <div className="numero w-12 shrink-0 text-center">
              <p className="text-2xl font-bold">{new Date(e.inicio).toLocaleDateString("pt-BR", { day: "2-digit", timeZone: "America/Sao_Paulo" })}</p>
              <p className="text-xs text-suave">{new Date(e.inicio).toLocaleDateString("pt-BR", { weekday: "short", timeZone: "America/Sao_Paulo" })}</p>
            </div>
            <div>
              <p className="font-semibold">{ICONE[e.tipo] || "📅"} {e.titulo}</p>
              <p className="text-sm text-suave"><Link className="underline" href={`/${e.slug}/app/calendario`}>{e.academia}</Link> · {dataHoraBR(e.inicio)}{e.local ? ` · ${e.local}` : ""}</p>
              {e.descricao && <p className="text-sm">{e.descricao}</p>}
            </div>
          </li>
        ))}
        {!mostrados.length && <p className="text-suave">Nenhum evento neste mês.</p>}
      </ul>
    </main>
  );
}
