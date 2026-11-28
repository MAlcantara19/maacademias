"use client";
import { useState } from "react";
import { GRUPOS, configDoMenu, ordenar, permitidos, type ItemMenu } from "@/lib/menu";

// Personalizar academia → Menu: ordem e o que aparece no menu (equipe e alunos).
// Vale para todo mundo da academia. O que fica escondido continua abrindo pela busca.
export function EditorMenu({ academia, onChange }: { academia: any; onChange: (menu: any) => void }) {
  const [quem, setQuem] = useState<"equipe" | "aluno">("equipe");
  const ctxFalso = quem === "equipe"
    ? { academia, equipe: true, admin: true, meusAlunos: [] }
    : { academia, equipe: false, admin: false, meusAlunos: [{ eu: true }] };
  const cfg = configDoMenu(academia, quem);
  const lista: ItemMenu[] = ordenar(permitidos(ctxFalso, ""), cfg);

  function salvar(ordem: string[], ocultos: string[]) {
    onChange({ ...(academia.menu || {}), [quem]: { ordem, ocultos } });
  }
  function mover(i: number, d: number) {
    const ids = lista.map((x) => x.id);
    const j = i + d;
    if (j < 1 || j >= ids.length) return; // o Início fica em primeiro
    [ids[i], ids[j]] = [ids[j], ids[i]];
    salvar(ids.filter((x) => x !== "inicio"), cfg.ocultos);
  }
  function alternar(id: string) {
    const ocultos = cfg.ocultos.includes(id) ? cfg.ocultos.filter((x) => x !== id) : [...cfg.ocultos, id];
    salvar(lista.map((x) => x.id).filter((x) => x !== "inicio"), ocultos);
  }
  function padrao() {
    const m = { ...(academia.menu || {}) };
    delete m[quem];
    onChange(Object.keys(m).length ? m : null);
  }

  let visiveis = 0;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-xl bg-painel2 p-1">
          {([["equipe", "Menu da equipe"], ["aluno", "Menu dos alunos"]] as const).map(([k, v]) => (
            <button key={k} type="button" onClick={() => setQuem(k)} className="rounded-lg px-3 py-1.5 text-sm font-semibold"
              style={quem === k ? { background: "var(--cor)", color: "#fff" } : {}}>{v}</button>
          ))}
        </div>
        <button type="button" className="text-sm text-suave underline" onClick={padrao}>Voltar ao padrão</button>
      </div>
      <p className="text-xs text-suave">
        Use ↑ ↓ para mudar a ordem e a chavinha para mostrar ou esconder. No celular, os 3 primeiros depois do Início ficam na barra de baixo.
        {quem === "equipe" && GRUPOS.length ? " No computador o menu continua separado em blocos (Tatame, Alunos, Dinheiro…), na ordem daqui." : ""}
        {" "}O que fica escondido continua abrindo pela busca 🔎.
      </p>
      <ul className="space-y-1">
        {lista.map((it, i) => {
          const on = it.fixo || !cfg.ocultos.includes(it.id);
          if (on) visiveis++;
          const naBarra = on && visiveis <= 4;
          return (
            <li key={it.id} className={`flex items-center gap-2 rounded-xl bg-painel2 px-2 py-1.5 ${on ? "" : "opacity-50"}`}>
              <span className="w-6 text-center text-lg" aria-hidden>{it.icone}</span>
              <span className="min-w-0 flex-1 truncate text-sm">
                {it.rotulo}
                {it.g && <span className="ml-1 text-xs text-suave">· {it.g}</span>}
                {naBarra && it.id !== "inicio" && <span className="ml-1 text-xs" style={{ color: "var(--cor)" }}>· barra do celular</span>}
              </span>
              {it.id !== "inicio" && (
                <>
                  <button type="button" className="rounded-lg px-2 py-1 hover:bg-painel" onClick={() => mover(i, -1)} aria-label={`Subir ${it.rotulo}`} disabled={i <= 1}>↑</button>
                  <button type="button" className="rounded-lg px-2 py-1 hover:bg-painel" onClick={() => mover(i, 1)} aria-label={`Descer ${it.rotulo}`} disabled={i >= lista.length - 1}>↓</button>
                </>
              )}
              {it.fixo ? <span className="w-11 text-center text-xs text-suave">fixo</span> : (
                <button type="button" role="switch" aria-checked={on} aria-label={`${on ? "Esconder" : "Mostrar"} ${it.rotulo}`} onClick={() => alternar(it.id)}
                  className="relative inline-block h-6 w-11 shrink-0 rounded-full transition" style={{ background: on ? "var(--color-ok)" : "var(--color-linha)" }}>
                  <span className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all" style={{ left: on ? "1.35rem" : "0.15rem" }} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
