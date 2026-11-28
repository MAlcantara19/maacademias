"use client";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { dataHoraBR } from "@/lib/util";

// LGPD: quem da equipe abriu dados sensíveis (ficha de saúde) e quando
export function AcessosSensiveis({ academiaId }: { academiaId: string }) {
  const sb = supabaseNavegador();
  const [lista, setLista] = useState<any[] | null>(null);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const [todos, setTodos] = useState(false);
  useEffect(() => {
    sb.from("acessos_sensiveis").select("*").eq("academia_id", academiaId).order("em", { ascending: false }).limit(100)
      .then(async ({ data, error }) => {
        if (error) return setLista(null);
        setLista(data || []);
        const ids = Array.from(new Set((data || []).map((x: any) => x.perfil_id)));
        if (ids.length) {
          const { data: p } = await sb.from("perfis").select("id, nome").in("id", ids);
          setNomes(Object.fromEntries((p || []).map((x: any) => [x.id, x.nome])));
        }
      });
  }, [academiaId]); // eslint-disable-line
  if (lista === null) return <p className="text-xs text-suave">Registro de acessos: rode o ATUALIZAR-35.sql para usar.</p>;
  const ver = todos ? lista : lista.slice(0, 10);
  return (
    <div className="space-y-1 text-sm">
      <p className="text-xs text-suave">Cada vez que alguém da equipe abre a ficha de saúde de um aluno, fica anotado aqui (LGPD).</p>
      {!lista.length ? <p className="text-xs text-suave">Nenhum acesso registrado ainda.</p> : (
        <ul className="divide-y divide-linha rounded-xl bg-painel2">
          {ver.map((x) => (
            <li key={x.id} className="flex flex-wrap justify-between gap-2 px-3 py-1.5">
              <span><b>{x.quem_nome || "Alguém da equipe"}</b> abriu a {x.oque} de <b>{nomes[x.perfil_id] || "um aluno"}</b></span>
              <span className="text-xs text-suave">{dataHoraBR(x.em)}</span>
            </li>
          ))}
        </ul>
      )}
      {lista.length > 10 && <button className="text-xs underline" onClick={() => setTodos(!todos)}>{todos ? "ver menos" : `ver todos (${lista.length})`}</button>}
    </div>
  );
}
