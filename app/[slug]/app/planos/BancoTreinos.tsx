"use client";
import { comDesfazer, useMsg } from "@/lib/toast";
import { useEffect, useMemo, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { Esqueleto } from "@/components/Esqueleto";

export const TIPOS_BANCO = ["Aquecimento", "Jogo", "Drill", "Técnica", "Físico", "Randori", "Volta à calma"];
const PUBLICOS: Record<string, string> = { todos: "Todos", kids: "Kids", adulto: "Adulto" };
const ICONE: Record<string, string> = { Aquecimento: "🔥", Jogo: "🎲", Drill: "🔁", "Técnica": "🥋", "Físico": "💪", Randori: "🤼", "Volta à calma": "🧘" };

// Banco de treinos e jogos: o MA traz uma lista pronta e cada academia soma os dela.
// Com `onEscolher`, vira o seletor do plano de aula ("Do banco").
export function BancoTreinos({ onEscolher }: { onEscolher?: (item: any) => void }) {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const [lista, setLista] = useState<any[] | null>(null);
  const [tipo, setTipo] = useState("");
  const [publico, setPublico] = useState("");
  const [busca, setBusca] = useState("");
  const [novo, setNovo] = useState<any>(null);
  const [msg, setMsg] = useMsg();
  const [aberto, setAberto] = useState<string | null>(null);

  async function carregar() {
    const { data, error } = await sb.from("treinos_banco").select("*").or(`academia_id.is.null,academia_id.eq.${ctx.academia.id}`).order("tipo").order("titulo");
    if (error) return setMsg(error.message.includes("treinos_banco") ? "Rode o ATUALIZAR-35.sql para usar o banco de treinos." : error.message);
    setLista(data || []);
  }
  useEffect(() => { carregar(); }, []); // eslint-disable-line

  const sem = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const filtrada = useMemo(() => (lista || []).filter((x) =>
    (!tipo || x.tipo === tipo) && (!publico || x.publico === publico || x.publico === "todos")
    && (!busca.trim() || sem(`${x.titulo} ${x.descricao || ""} ${x.modalidade || ""}`).includes(sem(busca.trim())))), [lista, tipo, publico, busca]);

  async function salvar() {
    if (!novo?.titulo?.trim()) return setMsg("Dê um nome ao treino.");
    const { error } = await sb.from("treinos_banco").insert({
      academia_id: ctx.academia.id, titulo: novo.titulo.trim(), tipo: novo.tipo || "Drill", publico: novo.publico || "todos",
      modalidade: novo.modalidade || null, minutos: Number(novo.minutos || 10), descricao: novo.descricao || null, material: novo.material || null, criado_por: ctx.membroId,
    });
    setMsg(error ? error.message : "Treino guardado no banco da academia.");
    if (!error) { setNovo(null); carregar(); }
  }
  function apagar(x: any) {
    const antes = lista;
    setLista((l) => (l || []).filter((y) => y.id !== x.id));
    comDesfazer(`“${x.titulo}” saiu do banco.`, () => sb.from("treinos_banco").delete().eq("id", x.id), { aoDesfazer: () => setLista(antes) });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input className="campo min-w-0 flex-1" type="search" placeholder="🔎 Buscar (ex.: pega, uchikomi, guarda)" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar treino" />
        <select className="campo w-auto" value={publico} onChange={(e) => setPublico(e.target.value)} aria-label="Público">
          <option value="">Kids e adulto</option><option value="kids">Kids</option><option value="adulto">Adulto</option>
        </select>
        {!onEscolher && <button className="btn" onClick={() => setNovo({ tipo: "Jogo", publico: "kids", minutos: 10 })}>+ Treino ou jogo</button>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {["", ...TIPOS_BANCO].map((t) => (
          <button key={t || "todos"} className="chip" onClick={() => setTipo(t)} style={tipo === t ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>{t ? `${ICONE[t] || ""} ${t}` : "Todos"}</button>
        ))}
      </div>
      {msg && <p className="text-sm text-suave">{msg}</p>}
      {novo && (
        <div className="grid gap-2 rounded-2xl border border-linha bg-painel p-3 sm:grid-cols-4">
          <input className="campo sm:col-span-2" placeholder="Nome (ex.: Pega-pega do jacaré)" value={novo.titulo || ""} onChange={(e) => setNovo({ ...novo, titulo: e.target.value })} />
          <select className="campo" value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value })} aria-label="Tipo">{TIPOS_BANCO.map((t) => <option key={t}>{t}</option>)}</select>
          <select className="campo" value={novo.publico} onChange={(e) => setNovo({ ...novo, publico: e.target.value })} aria-label="Público">{Object.entries(PUBLICOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input className="campo" placeholder="Arte (opcional)" value={novo.modalidade || ""} onChange={(e) => setNovo({ ...novo, modalidade: e.target.value })} />
          <input className="campo" type="number" placeholder="Minutos" value={novo.minutos || ""} onChange={(e) => setNovo({ ...novo, minutos: e.target.value })} aria-label="Minutos" />
          <input className="campo sm:col-span-2" placeholder="Material (opcional)" value={novo.material || ""} onChange={(e) => setNovo({ ...novo, material: e.target.value })} />
          <textarea className="campo min-h-20 sm:col-span-4" placeholder="Como funciona" value={novo.descricao || ""} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} />
          <div className="flex gap-2"><button className="btn" onClick={salvar}>Guardar</button><button className="btn-sec" onClick={() => setNovo(null)}>Cancelar</button></div>
        </div>
      )}
      {lista === null ? <Esqueleto tipo="lista" /> : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {filtrada.map((x) => (
            <li key={x.id} className="rounded-2xl bg-painel p-3">
              <div className="flex items-start gap-2">
                <span className="text-2xl" aria-hidden>{ICONE[x.tipo] || "🥋"}</span>
                <button className="min-w-0 flex-1 text-left" onClick={() => setAberto(aberto === x.id ? null : x.id)}>
                  <b className="block">{x.titulo}</b>
                  <span className="text-xs text-suave">{x.tipo} · {x.minutos} min · {PUBLICOS[x.publico] || x.publico}{x.modalidade ? ` · ${x.modalidade}` : ""}{x.academia_id ? " · da academia" : ""}</span>
                </button>
                {onEscolher && <button className="btn shrink-0 px-3 py-1 text-sm" onClick={() => onEscolher(x)}>+ Usar</button>}
              </div>
              {(aberto === x.id || onEscolher) && x.descricao && <p className="mt-1 text-sm text-suave">{x.descricao}{x.material ? ` · 🎒 ${x.material}` : ""}</p>}
              {aberto === x.id && x.academia_id && !onEscolher && <button className="mt-1 text-xs text-suave underline" onClick={() => apagar(x)}>apagar</button>}
            </li>
          ))}
          {!filtrada.length && <li className="text-suave">Nada encontrado.</li>}
        </ul>
      )}
    </div>
  );
}
