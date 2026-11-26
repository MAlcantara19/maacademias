"use client";
import { useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { GRUPOS_RECURSO, RECURSOS, doPlano, grupoRecurso, rotuloPlano } from "@/lib/planos";

// Painel master: liga/desliga cada recurso de uma academia por cima do plano.
// Igual ao plano = some da lista de exceções (volta a seguir o plano).
export function ChavinhasRecursos({ academia, onMudou }: { academia: { id: string; plano?: string | null; recursos?: Record<string, boolean> | null }; onMudou?: () => void }) {
  const sb = supabaseNavegador();
  const [recursos, setRecursos] = useState<Record<string, boolean>>(academia.recursos || {});
  const [erro, setErro] = useState("");
  const extras = Object.keys(recursos).length;

  async function salvar(novo: Record<string, boolean>) {
    const antes = recursos;
    setRecursos(novo); setErro("");
    const { error } = await sb.from("academias").update({ recursos: novo }).eq("id", academia.id);
    if (error) {
      setRecursos(antes);
      setErro(error.message.includes("recursos") ? "Rode o supabase/ATUALIZAR-28.sql para usar as chavinhas." : error.message);
      return;
    }
    onMudou?.();
  }
  function alternar(id: string) {
    const doPl = doPlano(academia.plano, id);
    const atual = typeof recursos[id] === "boolean" ? recursos[id] : doPl;
    const novo = { ...recursos };
    if (!atual === doPl) delete novo[id]; else novo[id] = !atual;
    salvar(novo);
  }

  return (
    <details className="rounded-xl bg-painel2 p-2 text-xs">
      <summary className="cursor-pointer font-semibold">🎛️ Recursos {extras ? `· ${extras} fora do plano` : `· iguais ao plano ${rotuloPlano(academia.plano)}`}</summary>
      {GRUPOS_RECURSO.map((g) => (
      <div key={g.id}>
      <p className="mt-3 border-b border-linha pb-0.5 font-bold uppercase tracking-wide text-suave">{g.nome}</p>
      <ul className="mt-1 space-y-1">
        {RECURSOS.filter((r) => grupoRecurso(r.id) === g.id).map((r) => {
          const doPl = doPlano(academia.plano, r.id);
          const fora = typeof recursos[r.id] === "boolean";
          const on = fora ? recursos[r.id] : doPl;
          return (
            <li key={r.id}>
              <button type="button" onClick={() => alternar(r.id)} role="switch" aria-checked={on}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-left hover:bg-painel">
                <span>{r.nome}{fora && <b className="ml-1" style={{ color: "var(--cor)" }}>{on ? "· ligado à parte" : "· desligado à parte"}</b>}</span>
                <span className="relative inline-block h-5 w-9 shrink-0 rounded-full transition" style={{ background: on ? "var(--color-ok)" : "var(--color-linha, #64748b55)" }}>
                  <span className="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all" style={{ left: on ? "1.1rem" : "0.15rem" }} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      </div>
      ))}
      {extras > 0 && <button type="button" className="mt-2 underline" onClick={() => salvar({})}>↩️ Voltar tudo ao plano</button>}
      {erro && <p className="mt-1 text-erro">{erro}</p>}
    </details>
  );
}
