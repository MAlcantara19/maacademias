"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { ChavinhasRecursos } from "@/components/ChavinhasRecursos";
import { DonoAcesso } from "@/components/DonoAcesso";
import { Avatar } from "@/components/Avatar";
import { Esqueleto } from "@/components/Esqueleto";
import { loginParaMostrar } from "@/lib/loginWhats";
import { dataBR } from "@/lib/util";

const PAPEL: Record<string, string> = { admin: "🛡️ admin", professor: "🥋 professor", aluno: "🙂 aluno" };

// Master dentro da academia: quem tem acesso, os recursos ligados e o acesso do dono,
// sem sair para o painel geral. Só o master vê.
export default function MasterNaAcademia() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const router = useRouter();
  const [a, setA] = useState<any>(null);
  const [pessoas, setPessoas] = useState<any[] | null>(null);
  const [filtro, setFiltro] = useState<"todos" | "equipe" | "aluno" | "sem">("todos");
  const [busca, setBusca] = useState("");

  async function carregar() {
    const [{ data: ac }, { data: ms }] = await Promise.all([
      sb.from("academias").select("*").eq("id", ctx.academia.id).maybeSingle(),
      sb.from("membros").select("id, papel, ativo, entrou_em, perfil_id, perfis(nome, email, telefone, foto_url, user_id, ultimo_acesso)").eq("academia_id", ctx.academia.id),
    ]);
    setA(ac);
    // uma linha por pessoa, com todos os papéis
    const mapa = new Map<string, any>();
    for (const m of ms || []) {
      const p = mapa.get(m.perfil_id) || { perfil_id: m.perfil_id, perfil: (m as any).perfis, papeis: [] as string[], ativo: false, entrou: m.entrou_em };
      p.papeis.push(m.papel); p.ativo ||= m.ativo;
      mapa.set(m.perfil_id, p);
    }
    setPessoas(Array.from(mapa.values()).sort((x, y) => String(x.perfil?.nome).localeCompare(String(y.perfil?.nome))));
  }
  useEffect(() => { if (ctx.master) carregar(); }, []); // eslint-disable-line

  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (pessoas || []).filter((p) =>
      (filtro === "todos" || (filtro === "equipe" ? p.papeis.some((x: string) => x !== "aluno") : filtro === "aluno" ? p.papeis.includes("aluno") : !p.perfil?.user_id))
      && (!t || `${p.perfil?.nome} ${p.perfil?.email} ${p.perfil?.telefone}`.toLowerCase().includes(t)));
  }, [pessoas, filtro, busca]);

  if (!ctx.master) return <p className="text-suave">Só o master vê esta tela.</p>;
  if (!a || !pessoas) return <Esqueleto tipo="lista" />;

  const comLogin = pessoas.filter((p) => p.perfil?.user_id).length;
  const ativos = pessoas.filter((p) => p.ativo).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm uppercase tracking-wide text-suave">Só você (master) vê</p>
          <h1 className="text-4xl font-extrabold">👑 Master: {a.nome}</h1>
          <p className="text-suave">Plano <b>{a.plano || "base"}</b>{a.teste_ate ? ` · teste até ${dataBR(a.teste_ate)}` : ""} · {a.ativa === false ? "desativada" : "ativa"} · /{a.slug}</p>
        </div>
        <Link href={`/master/academias/${a.id}`} className="btn-sec text-sm">Abrir no painel master ↗</Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["👥", pessoas.length, "pessoas"], ["✅", ativos, "ativas"], ["🔑", comLogin, "com login"], ["⏳", pessoas.length - comLogin, "sem login ainda"]].map(([i, n, r]) => (
          <div key={r as string} className="rounded-2xl bg-painel p-4"><p className="text-2xl" aria-hidden>{i}</p><p className="numero text-3xl font-extrabold">{n}</p><p className="text-sm text-suave">{r}</p></div>
        ))}
      </div>

      <section className="space-y-3 rounded-2xl bg-painel p-4">
        <h2 className="text-2xl font-bold">🎛️ Recursos desta academia</h2>
        <p className="text-sm text-suave">As chavinhas valem só aqui, por cima do plano. Ligar para testar uma novidade antes de soltar para todas.</p>
        <ChavinhasRecursos key={`${a.id}-${a.plano}`} academia={a} onMudou={() => { carregar(); router.refresh(); }} />
        <p className="text-sm">Funções do dia a dia (mensalidades, ranking, sequência…): <Link className="underline" href={`/${a.slug}/app/config`}>Personalizar academia → Funções ligadas</Link> · Lembretes: <Link className="underline" href={`/${a.slug}/app/lembretes`}>Lembretes automáticos</Link></p>
      </section>

      <DonoAcesso academia={a} />

      <section className="space-y-3 rounded-2xl bg-painel p-4">
        <h2 className="text-2xl font-bold">🔑 Quem tem acesso</h2>
        <div className="flex flex-wrap gap-2">
          {([["todos", "Todos"], ["equipe", "Equipe"], ["aluno", "Alunos"], ["sem", "Sem login"]] as const).map(([k, r]) => (
            <button key={k} className="chip py-1.5" onClick={() => setFiltro(k)} style={filtro === k ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : undefined}>{r}</button>
          ))}
          <input className="campo ml-auto w-full py-1.5 sm:w-64" type="search" placeholder="🔎 Nome, e-mail ou WhatsApp" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar pessoa" />
        </div>
        <ul className="divide-y divide-linha">
          {lista.map((p) => (
            <li key={p.perfil_id} className={`flex flex-wrap items-center gap-3 py-2.5 ${p.ativo ? "" : "opacity-60"}`}>
              <Avatar foto={p.perfil?.foto_url} nome={p.perfil?.nome} tamanho={40} mostrarFaixa={false} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1 font-semibold">{p.perfil?.nome || "—"}{p.papeis.map((x: string) => <span key={x} className="chip text-[11px]">{PAPEL[x] || x}</span>)}{!p.ativo && <span className="chip text-[11px]">inativo</span>}</p>
                <p className="truncate text-xs text-suave">
                  {p.perfil?.user_id ? `🔑 ${loginParaMostrar(p.perfil?.email) || "login com Google"}` : "⏳ ainda sem login"}
                  {p.perfil?.ultimo_acesso ? ` · último acesso ${dataBR(String(p.perfil.ultimo_acesso).slice(0, 10))}` : p.perfil?.user_id ? " · nunca abriu" : ""}
                </p>
              </div>
              {p.papeis.includes("aluno") && <Link className="text-sm underline" href={`/${a.slug}/app/alunos`}>alunos</Link>}
            </li>
          ))}
          {!lista.length && <li className="py-3 text-sm text-suave">Ninguém neste filtro.</li>}
        </ul>
      </section>
    </div>
  );
}
