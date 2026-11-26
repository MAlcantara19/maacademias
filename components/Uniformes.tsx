"use client";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { dataBR } from "@/lib/util";
import { AVALIACOES, NOME_AVALIACAO, TAMANHOS_FAIXA, TAMANHOS_JUDOGI, alertaUniforme } from "@/lib/uniformes";

type Tipo = "judogi" | "faixa";
const TITULO: Record<Tipo, string> = { judogi: "Judogi", faixa: "Tamanho da faixa" };

// Ficha do aluno: tamanho do judogi e da faixa, com "ficou bom?" e histórico.
// A equipe troca o tamanho; aluno/responsável também podem avisar "ficou curto".
export function Uniformes({ membroId, perfilId, podeEditar, podeAvisar }: { membroId: string; perfilId?: string | null; podeEditar: boolean; podeAvisar: boolean }) {
  const sb = supabaseNavegador();
  const [lista, setLista] = useState<any[] | null>(null);
  const [trocar, setTrocar] = useState<Tipo | "">("");
  const [novo, setNovo] = useState("");
  const [erro, setErro] = useState("");

  async function carregar() {
    const { data, error } = await sb.from("uniformes").select("*").eq("membro_id", membroId).order("data", { ascending: false }).order("criado_em", { ascending: false });
    if (error) { setErro(error.message.includes("uniformes") ? "Rode o supabase/ATUALIZAR-29.sql para usar judogi e faixa." : error.message); return setLista([]); }
    setLista(data || []);
  }
  useEffect(() => { carregar(); }, [membroId]); // eslint-disable-line

  async function registrar(tipo: Tipo, tamanho: string, avaliacao: string | null) {
    setErro("");
    const { error } = await sb.from("uniformes").insert({ membro_id: membroId, tipo, tamanho, avaliacao, registrado_por: perfilId || null });
    if (error) return setErro(error.message);
    setTrocar(""); setNovo(""); carregar();
  }

  if (!lista) return <p className="text-sm text-suave">Carregando…</p>;
  return (
    <div className="space-y-4">
      {(["judogi", "faixa"] as Tipo[]).map((tipo) => {
        const hist = lista.filter((u) => u.tipo === tipo);
        const u = hist[0];
        const al = alertaUniforme(u?.tamanho, u?.data, u?.avaliacao);
        return (
          <div key={tipo} className="rounded-xl bg-painel2 p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs text-suave">{TITULO[tipo]}</p>
                <p className="numero text-3xl font-bold">{u?.tamanho || "—"} {al.alerta && <span title="Precisa de atenção">⚠️</span>}</p>
                <p className="text-xs text-suave">{u ? `${u.avaliacao ? NOME_AVALIACAO[u.avaliacao] : "indicado"} · ${dataBR(u.data)}` : "Ainda não registrado"}{al.alerta && u ? ` · ${al.texto}` : ""}</p>
              </div>
              {podeEditar && <button className="btn-sec shrink-0 text-sm" onClick={() => { setTrocar(trocar === tipo ? "" : tipo); setNovo(""); }}>{u ? "Trocar tamanho" : "Registrar"}</button>}
            </div>

            {trocar === tipo && (
              <div className="mt-2 flex gap-2">
                <input className="campo" list={`tam-${tipo}`} placeholder={tipo === "judogi" ? "Ex.: M2, A1" : "Ex.: 2,40 m"} value={novo} onChange={(e) => setNovo(e.target.value)} />
                <datalist id={`tam-${tipo}`}>{(tipo === "judogi" ? TAMANHOS_JUDOGI : TAMANHOS_FAIXA).map((t) => <option key={t} value={t} />)}</datalist>
                <button className="btn shrink-0" disabled={!novo.trim()} onClick={() => registrar(tipo, novo.trim().toUpperCase().replace(/ M$/, " m"), null)}>Salvar</button>
              </div>
            )}

            {u && (podeEditar || podeAvisar) && (
              <div className="mt-2">
                <p className="mb-1 text-xs text-suave">Conferiu hoje? Como ficou o {u.tamanho}:</p>
                <div className="flex flex-wrap gap-1">
                  {AVALIACOES[tipo].map((a) => (
                    <button key={a.id} className="chip text-xs" onClick={() => registrar(tipo, u.tamanho, a.id)}>
                      {a.id === "bom" ? "👍 " : ""}{a.nome}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {hist.length > 1 && (
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer text-suave">Histórico ({hist.length})</summary>
                <ul className="mt-1 space-y-0.5">
                  {hist.slice(0, 12).map((h) => <li key={h.id}>{dataBR(h.data)} · <b>{h.tamanho}</b> · {h.avaliacao ? NOME_AVALIACAO[h.avaliacao] : "indicado"}</li>)}
                </ul>
              </details>
            )}
          </div>
        );
      })}
      {erro && <p className="text-sm text-alerta">{erro}</p>}
    </div>
  );
}
