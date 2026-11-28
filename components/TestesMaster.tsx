"use client";
import { useState } from "react";
import Link from "next/link";
import { supabaseNavegador } from "@/lib/supabase/client";
import { PLANOS_ESCOLHA, PRECO_PLANO, ROTULO_PLANO } from "@/lib/planos";
import { dataBR, hojeISO } from "@/lib/util";

const SITUACAO: Record<string, string> = { teste: "🎁 em teste", aguardando: "⌛ teste acabou", pausada: "⏸️ pausada" };

// Painel master: academias criadas pelo "Teste grátis" (/comecar). Aprovar (plano e valor), mais 7 dias ou pausar.
export function TestesMaster({ academias, onMudou }: { academias: any[]; onMudou: () => void }) {
  const sb = supabaseNavegador();
  const [esc, setEsc] = useState<Record<string, { plano: string; valor: string }>>({});
  const [msg, setMsg] = useState("");
  const hoje = hojeISO();
  const lista = academias.filter((a) => a.status && a.status !== "ativa")
    .sort((x, y) => String(x.teste_ate || "").localeCompare(String(y.teste_ate || "")));
  if (!lista.length) return null;

  async function decidir(a: any, acao: string) {
    const e = esc[a.id] || { plano: "completo", valor: String(PRECO_PLANO.completo) };
    if (acao === "pausar" && !confirm(`Pausar ${a.nome}? O app fica só para consulta até você liberar.`)) return;
    const { data, error } = await sb.rpc("decidir_teste", {
      p_academia: a.id, p_acao: acao, p_plano: acao === "aprovar" ? e.plano : null,
      p_valor: acao === "aprovar" ? Number(String(e.valor).replace(",", ".")) || 0 : null, p_dia: 10,
    });
    setMsg(error ? error.message : `${a.nome}: ${data}`);
    onMudou();
  }

  return (
    <section className="space-y-3 rounded-2xl border-2 p-4" style={{ borderColor: "var(--color-alerta)" }}>
      <h2 className="text-2xl font-bold">🆕 Academias no teste grátis ({lista.length})</h2>
      {msg && <p className="text-sm" role="status">{msg}</p>}
      <ul className="space-y-2">
        {lista.map((a) => {
          const e = esc[a.id] || { plano: "completo", valor: String(PRECO_PLANO.completo) };
          const venceu = a.status !== "teste" || (a.teste_ate && a.teste_ate < hoje);
          const zap = String(a.whatsapp || "").replace(/\D/g, "");
          return (
            <li key={a.id} className="space-y-2 rounded-xl bg-painel p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/master/academias/${a.id}`} className="font-semibold underline">{a.nome}</Link>
                  <p className="text-sm text-suave">{a.cidade} · {SITUACAO[a.status] || a.status}{a.teste_ate ? ` · até ${dataBR(a.teste_ate)}` : ""}{venceu && a.status === "teste" ? " (venceu)" : ""}</p>
                </div>
                <span className="flex gap-2">
                  {zap && <a className="btn-sec px-3 py-1.5 text-sm" target="_blank" href={`https://wa.me/${zap.length <= 11 ? "55" + zap : zap}?text=${encodeURIComponent(`Olá! Aqui é do MA Academias. Vi que vocês criaram a ${a.nome}. Posso ajudar a configurar?`)}`}>WhatsApp</a>}
                  <Link className="btn-sec px-3 py-1.5 text-sm" href={`/${a.slug}/app`}>Abrir</Link>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <select className="campo w-auto py-1.5" value={e.plano} onChange={(x) => setEsc({ ...esc, [a.id]: { plano: x.target.value, valor: String(PRECO_PLANO[x.target.value] ?? "") } })} aria-label="Plano">
                  {PLANOS_ESCOLHA.map((p) => <option key={p} value={p}>{ROTULO_PLANO[p]}</option>)}
                </select>
                <input className="campo w-24 py-1.5" inputMode="decimal" placeholder="R$/mês" value={e.valor} onChange={(x) => setEsc({ ...esc, [a.id]: { ...e, valor: x.target.value } })} aria-label="Valor por mês" />
                <button className="btn px-3 py-1.5 text-sm" onClick={() => decidir(a, "aprovar")}>✅ Aprovar</button>
                <button className="btn-sec px-3 py-1.5 text-sm" onClick={() => decidir(a, "mais7")}>🎁 Mais 7 dias</button>
                {a.status !== "pausada" && <button className="btn-sec px-3 py-1.5 text-sm" onClick={() => decidir(a, "pausar")}>⏸️ Pausar</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
