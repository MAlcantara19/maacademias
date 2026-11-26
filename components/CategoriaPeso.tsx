"use client";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { MARGEM_IDEAL, kg, situacaoPeso, type Categoria } from "@/lib/categoriaPeso";

type Linha = { modalidade: string; classe: string | null; idade: number | null; cats: Categoria[] };

// Na ficha do aluno: categoria de peso de cada modalidade com tabela (judô 2026),
// quanto pode ganhar e quanto precisa perder para descer de categoria.
export function CategoriaPeso({ membroId, peso }: { membroId: string; peso: number | null }) {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);

  useEffect(() => {
    const sb = supabaseNavegador();
    (async () => {
      const { data: at } = await sb.from("atletas_categoria").select("modalidade_id, classe, sexo, idade_campeonato").eq("membro_id", membroId);
      if (!at?.length) return setLinhas([]);
      const mods = Array.from(new Set(at.map((a: any) => a.modalidade_id)));
      const [{ data: ms }, { data: cls }] = await Promise.all([
        sb.from("modalidades").select("id, nome").in("id", mods),
        sb.from("classes_idade").select("id, nome, modalidade_id, categorias_peso(nome, limite_kg, ordem, sexo)").in("modalidade_id", mods),
      ]);
      const out: Linha[] = [];
      for (const a of at as any[]) {
        const classes = (cls || []).filter((c: any) => c.modalidade_id === a.modalidade_id);
        if (!classes.length) continue; // modalidade sem tabela de peso
        const c = classes.find((k: any) => k.nome === a.classe);
        out.push({
          modalidade: ms?.find((m: any) => m.id === a.modalidade_id)?.nome || "",
          classe: a.classe, idade: a.idade_campeonato,
          cats: (c?.categorias_peso || []).filter((k: any) => k.sexo === a.sexo || k.sexo === "misto"),
        });
      }
      setLinhas(out);
    })();
  }, [membroId]);

  if (!linhas?.length) return null;
  return (
    <div className="mb-4 space-y-3">
      {linhas.map((l, i) => {
        const s = peso ? situacaoPeso(l.cats, peso) : null;
        return (
          <div key={i} className="rounded-xl bg-painel2 p-3 text-sm">
            <p className="text-xs text-suave">{l.modalidade} · categoria de peso</p>
            {!l.classe ? (
              <p className="mt-1">{l.idade != null && l.idade < 7 ? "Menos de 7 anos: só festival, sem categoria de peso." : "Sem classe para a idade (confira a data de nascimento)."}</p>
            ) : !peso ? (
              <p className="mt-1"><b>{l.classe}</b> · registre o peso para ver a categoria.</p>
            ) : !s ? (
              <p className="mt-1"><b>{l.classe}</b> · confira o sexo no cadastro.</p>
            ) : (
              <>
                <p className="mt-1 text-xl font-bold">{l.classe} · {s.atual.nome} {s.apertado ? "⚠️" : "✅"}</p>
                <ul className="mt-1 space-y-0.5">
                  {s.folga == null
                    ? <li>Categoria aberta: sem limite de peso.</li>
                    : <li>Pode ganhar até <b>{kg(s.folga)}</b> sem mudar de categoria
                        {s.apertado ? <> · <b className="text-alerta">no limite</b> (o ideal é ficar {MARGEM_IDEAL} kg abaixo: até {kg(Number(s.atual.limite_kg) - MARGEM_IDEAL)})</> : null}</li>}
                  {s.abaixo && s.perderPara != null && (
                    <li>Para descer para <b>{s.abaixo.nome}</b>: perder {kg(s.perderPara)} (com folga de {MARGEM_IDEAL} kg: {kg(s.perderIdeal!)})</li>
                  )}
                  {s.acima && <li className="text-suave">Categoria de cima: {s.acima.nome}</li>}
                </ul>
                <div className="mt-2 flex flex-wrap gap-1">
                  {[...l.cats].sort((a, b) => (a.limite_kg ?? 1e9) - (b.limite_kg ?? 1e9)).map((c) => (
                    <span key={c.nome} className="chip text-[11px]" style={c.nome === s.atual.nome ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>
                      {c.nome.replace(/^.* ([-+]\d+ kg)$/, "$1")}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
