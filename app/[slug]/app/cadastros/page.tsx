"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { dataBR, whatsapp } from "@/lib/util";
import { Avatar } from "@/components/Avatar";
import { Esqueleto } from "@/components/Esqueleto";
import { Vazio } from "@/components/Vazio";
import { useMostrarAos } from "@/lib/useMostrarAos";

// Cadastro geral: todo mundo que já passou pela academia — alunos treinando, ex-alunos,
// professores, admins e responsáveis — num lugar só, com busca e filtros.
const FILTROS = [
  ["todos", "Todos"], ["treinando", "Treinando"], ["ex", "Ex-alunos"], ["equipe", "Equipe"], ["responsaveis", "Responsáveis"], ["sem_login", "Sem login"],
] as const;
const PAPEL: Record<string, string> = { aluno: "Aluno", professor: "Professor", admin: "Admin" };

export default function CadastroGeral() {
  const ctx = useCtx();
  const base = `/${ctx.academia.slug}/app`;
  const [lista, setLista] = useState<any[] | null>(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number][0]>("todos");
  const [q, setQ] = useState("");
  const [ordem, setOrdem] = useState<"nome" | "entrou" | "saiu" | "ultima">("nome");

  useEffect(() => {
    supabaseNavegador().rpc("cadastro_geral", { p_academia: ctx.academia.id }).then(({ data, error }) => {
      if (error) setErro(/function|cadastro_geral/.test(error.message) ? "O cadastro geral precisa do ATUALIZAR-36.sql no banco." : error.message);
      else setLista(data || []);
    });
  }, [ctx.academia.id]);

  const enriquecida = useMemo(() => (lista || []).map((p) => {
    const papeis = p.papeis || [];
    const aluno = papeis.find((x: any) => x.papel === "aluno");
    const equipe = papeis.filter((x: any) => x.papel !== "aluno");
    return { ...p, aluno, equipe, treinando: aluno?.ativo, ex: aluno && !aluno.ativo, responsavel: !!p.dependentes?.length,
      entrou: papeis.map((x: any) => x.entrou_em).filter(Boolean).sort()[0] || null, saiu: aluno?.saiu_em || null };
  }), [lista]);
  const sem = (x: string) => (x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const filtrada = useMemo(() => {
    const t = sem(q.trim());
    return enriquecida
      .filter((p) => filtro === "todos" || (filtro === "treinando" && p.treinando) || (filtro === "ex" && p.ex) || (filtro === "equipe" && p.equipe.length)
        || (filtro === "responsaveis" && p.responsavel) || (filtro === "sem_login" && !p.tem_login))
      .filter((p) => !t || sem(`${p.nome} ${p.apelido || ""} ${p.email || ""} ${p.telefone || ""} ${(p.dependentes || []).join(" ")}`).includes(t))
      .sort((a, b) => ordem === "nome" ? sem(a.nome).localeCompare(sem(b.nome))
        : ordem === "entrou" ? String(b.entrou || "").localeCompare(String(a.entrou || ""))
        : ordem === "saiu" ? String(b.saiu || "").localeCompare(String(a.saiu || ""))
        : String(b.ultima_presenca || "").localeCompare(String(a.ultima_presenca || "")));
  }, [enriquecida, filtro, q, ordem]);
  const { visiveis, sentinela } = useMostrarAos(filtrada, 40);
  const conta = (f: string) => enriquecida.filter((p) => f === "todos" || (f === "treinando" && p.treinando) || (f === "ex" && p.ex) || (f === "equipe" && p.equipe.length) || (f === "responsaveis" && p.responsavel) || (f === "sem_login" && !p.tem_login)).length;

  function exportar() {
    const linhas = [["Nome", "Apelido", "Situação", "Papéis", "Telefone", "E-mail", "Nascimento", "Entrou", "Saiu", "Motivo da saída", "Última presença", "Responsável por"]];
    filtrada.forEach((p) => linhas.push([p.nome, p.apelido || "", p.treinando ? "Treinando" : p.ex ? "Ex-aluno" : p.equipe.length ? "Equipe" : "Responsável",
      (p.papeis || []).map((x: any) => PAPEL[x.papel]).join(" + "), p.telefone || "", p.email || "", p.nascimento || "", p.entrou || "", p.saiu || "", p.aluno?.motivo || "", p.ultima_presenca || "", (p.dependentes || []).join(", ")]));
    const csv = "﻿" + linhas.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = "cadastro-geral.csv"; a.click();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-4xl font-extrabold">🗃️ Cadastro geral</h1>
          <p className="text-sm text-suave">Todo mundo que já passou pela academia: quem treina, quem saiu, a equipe e os responsáveis.</p>
        </div>
        <div className="flex gap-2">
          <Link href={`${base}/alunos`} className="btn-sec text-sm">👥 Alunos</Link>
          {lista && lista.length > 0 && <button className="btn-sec text-sm" onClick={exportar}>⬇️ Planilha</button>}
        </div>
      </div>
      {erro ? <Vazio icone="🛠️" titulo="Quase lá" texto={erro} /> : !lista ? <Esqueleto linhas={8} /> : !lista.length ? (
        <Vazio icone="🗃️" titulo="Ninguém cadastrado ainda" texto="Comece cadastrando a equipe e os alunos. Tudo que for cadastrado aparece aqui, inclusive quem sair um dia."
          acao={{ rotulo: "Cadastrar alunos", href: `${base}/alunos` }} acao2={{ rotulo: "Cadastrar equipe", href: `${base}/gestao` }} />
      ) : (
        <>
          <input className="campo" placeholder="🔎 Nome, apelido, telefone, e-mail ou nome do filho…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="-mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
            {FILTROS.map(([k, r]) => (
              <button key={k} onClick={() => setFiltro(k)} className="shrink-0 rounded-xl px-3 py-1.5 text-sm font-semibold"
                style={filtro === k ? { background: "var(--cor)", color: "#fff" } : { background: "var(--color-painel)" }}>{r} <span className="opacity-75">{conta(k)}</span></button>
            ))}
            <select className="campo ml-auto w-auto shrink-0 py-1.5 text-sm" value={ordem} onChange={(e) => setOrdem(e.target.value as any)} aria-label="Ordenar">
              <option value="nome">A–Z</option><option value="entrou">Entrou por último</option><option value="saiu">Saiu por último</option><option value="ultima">Treinou por último</option>
            </select>
          </div>
          {!filtrada.length ? <Vazio compacto icone="🔎" titulo="Ninguém com esse filtro" texto="Tente outro nome ou outro filtro." acao={{ rotulo: "Limpar busca", onClick: () => { setQ(""); setFiltro("todos"); } }} /> : (
            <ul className="space-y-2">
              {visiveis.map((p) => {
                const w = whatsapp(p.telefone, "");
                return (
                  <li key={p.perfil_id} className="flex items-center gap-3 rounded-2xl bg-painel p-3" style={p.ex ? { opacity: 0.85 } : undefined}>
                    <Avatar foto={p.foto_url} nome={p.nome} cor={p.faixa?.cor} grau={p.faixa?.grau} faixa={p.faixa?.faixa} modalidade={p.faixa?.modalidade} tamanho={44} />
                    <div className="min-w-0 flex-1">
                      {p.aluno ? <Link href={`${base}/alunos/${p.aluno.membro_id}`} className="block truncate font-semibold">{p.apelido || p.nome}</Link> : <b className="block truncate">{p.apelido || p.nome}</b>}
                      <div className="mt-0.5 flex flex-wrap gap-1 text-[11px]">
                        {p.treinando && <span className="chip border-ok text-ok">treinando</span>}
                        {p.ex && <span className="chip">saiu{p.saiu ? ` em ${dataBR(p.saiu)}` : ""}{p.aluno?.motivo ? ` · ${p.aluno.motivo}` : ""}</span>}
                        {p.equipe.map((x: any) => <span key={x.papel} className="chip" style={{ borderColor: "var(--cor)" }}>{PAPEL[x.papel]}{!x.ativo ? " (inativo)" : ""}</span>)}
                        {p.responsavel && <span className="chip">responsável por {p.dependentes.join(", ")}</span>}
                        {!p.tem_login && <span className="chip text-suave">sem login</span>}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-suave">{[p.entrou && `desde ${dataBR(p.entrou)}`, p.ultima_presenca && `último treino ${dataBR(p.ultima_presenca)}`, p.email].filter(Boolean).join(" · ")}</p>
                    </div>
                    {w && <a href={w} target="_blank" rel="noreferrer" className="rounded-xl bg-painel2 px-2.5 py-2 text-sm" aria-label={`WhatsApp de ${p.nome}`}>💬</a>}
                  </li>
                );
              })}
            </ul>
          )}
          {sentinela}
        </>
      )}
    </div>
  );
}
