"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";
import { nomeGrupo } from "@/lib/tecnicas";
import { dataBR, primeiroNome } from "@/lib/util";
import { Esqueleto } from "@/components/Esqueleto";
import { Vazio } from "@/components/Vazio";
import { Avatar } from "@/components/Avatar";
import { FaixaDesenho } from "@/components/FaixaDesenho";
import { CartaoTecnica } from "@/components/CartaoTecnica";

// Programa técnico por faixa: a matéria da PRÓXIMA faixa de cada aluno.
// O professor marca o que o aluno já domina; o aluno vê quanto falta.
// (Técnicas da faixa Azul = o que o faixa branca demonstra para ir para a azul.)
const alvoDe = (faixas: string[], atual?: string | null) => faixas[(atual ? faixas.indexOf(atual) : 0) + 1] || null;
const corDe = (mod: any, f?: string | null) => (f && mod?.cores_graduacoes?.[mod.graduacoes.indexOf(f)]) || null;

export default function Programa() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const [mods, setMods] = useState<any[] | null>(null);
  useEffect(() => {
    sb.from("modalidades").select("id, nome, graduacoes, cores_graduacoes").eq("academia_id", ctx.academia.id).eq("ativa", true).order("ordem")
      .then(({ data }) => setMods(data || []));
  }, []); // eslint-disable-line
  if (ctx.academia.modulos?.tecnicas !== true || ctx.academia.modulos?.programa === false) {
    return <Vazio icone="🎯" titulo="Programa por faixa desligado" texto="Ele usa as técnicas cadastradas da academia. Fale com a academia (ou com o suporte) para ligar." />;
  }
  if (!mods) return <Esqueleto tipo="lista" />;
  return ctx.equipe ? <VisaoEquipe mods={mods} /> : <VisaoAluno mods={mods} />;
}

// ---------------------------------------------------------------- aluno (ou responsável)
function VisaoAluno({ mods }: { mods: any[] }) {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const [quem, setQuem] = useState<string>(ctx.meusAlunos[0]?.id || "");
  const [dados, setDados] = useState<any>(null);
  const [aberta, setAberta] = useState<any>(null);

  useEffect(() => {
    if (!quem) return;
    setDados(null);
    (async () => {
      const [{ data: grads }, { data: mats }, { data: dom }] = await Promise.all([
        sb.from("graduacoes").select("modalidade_id, faixa, grau, data").eq("membro_id", quem).order("data"),
        sb.from("matriculas").select("turmas(modalidade_id)").eq("membro_id", quem).eq("status", "ativa"),
        sb.from("tecnicas_dominadas").select("tecnica_id, em").eq("membro_id", quem),
      ]);
      const atual: Record<string, any> = {};
      (grads || []).forEach((g: any) => { atual[g.modalidade_id] = g; });
      const ids = Array.from(new Set([...(mats || []).map((m: any) => m.turmas?.modalidade_id), ...Object.keys(atual)].filter(Boolean)));
      const { data: tecs } = ids.length ? await sb.from("tecnicas").select("*").in("modalidade_id", ids).order("ordem") : { data: [] as any[] };
      setDados({ atual, ids, tecs: tecs || [], dom: new Map((dom || []).map((d: any) => [d.tecnica_id, d.em])) });
    })();
  }, [quem]); // eslint-disable-line

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-4xl font-extrabold">🎯 {ctx.meusAlunos.length > 1 || !ctx.meusAlunos[0]?.eu ? "Programa por faixa" : "Meu programa"}</h1>
        <p className="text-suave">A matéria da sua próxima faixa. O professor marca ✅ o que você já domina.</p>
      </div>
      {ctx.meusAlunos.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {ctx.meusAlunos.map((m: any) => (
            <button key={m.id} className="chip py-2" onClick={() => setQuem(m.id)} style={quem === m.id ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>{primeiroNome(m.apelido || m.nome)}</button>
          ))}
        </div>
      )}
      {!quem ? <Vazio icone="🥋" titulo="Nenhum aluno ligado à sua conta" texto="Quando a academia ligar você (ou seus filhos) a uma turma, a matéria aparece aqui." /> : !dados ? <Esqueleto tipo="cartoes" /> : !dados.ids.length ? (
        <Vazio icone="🥋" titulo="Sem turma ainda" texto="Quando você estiver numa turma, a matéria da sua próxima faixa aparece aqui." />
      ) : dados.ids.map((mid: string) => {
        const mod = mods.find((m) => m.id === mid);
        if (!mod) return null;
        const faixas: string[] = mod.graduacoes || [];
        const g = dados.atual[mid];
        const alvo = alvoDe(faixas, g?.faixa);
        const lista = dados.tecs.filter((t: any) => t.modalidade_id === mid && t.faixa === alvo);
        const feitas = lista.filter((t: any) => dados.dom.has(t.id)).length;
        const pct = lista.length ? Math.round((feitas / lista.length) * 100) : 0;
        const anteriores = dados.tecs.filter((t: any) => t.modalidade_id === mid && t.faixa && faixas.indexOf(t.faixa) <= faixas.indexOf(g?.faixa || faixas[0]) && faixas.indexOf(t.faixa) >= 0);
        return (
          <section key={mid} className="overflow-hidden rounded-3xl bg-painel">
            <div className="space-y-3 p-4" style={{ background: `linear-gradient(120deg, color-mix(in srgb, ${corDe(mod, alvo) || "var(--cor)"} 25%, transparent), transparent 75%)` }}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-suave">{mod.nome} · você é faixa {String(g?.faixa || faixas[0] || "—").toLowerCase()}</p>
                  <h2 className="text-2xl font-extrabold">{alvo ? `Rumo à faixa ${alvo.toLowerCase()}` : "Você chegou na última faixa 🖤"}</h2>
                </div>
                {alvo && <FaixaDesenho faixa={alvo} cor={corDe(mod, alvo)} modalidade={mod.nome} largura={120} />}
              </div>
              {alvo && lista.length > 0 && (
                <div>
                  <div className="flex items-baseline justify-between text-sm"><span><b className="numero text-xl">{feitas}</b> de {lista.length} técnicas dominadas</span><b className="numero">{pct}%</b></div>
                  <div className="mt-1 h-3 overflow-hidden rounded-full bg-painel2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso da matéria">
                    <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: pct === 100 ? "var(--color-ok)" : "var(--cor)" }} />
                  </div>
                  {pct === 100 && <p className="mt-2 font-semibold" style={{ color: "var(--color-ok)" }}>🎯 Matéria completa! Agora é com o professor: fale com ele sobre o exame.</p>}
                </div>
              )}
            </div>
            {alvo && !lista.length && <p className="p-4 text-sm text-suave">O professor ainda não cadastrou a matéria da faixa {alvo.toLowerCase()} de {mod.nome}.</p>}
            {lista.length > 0 && (
              <ul className="divide-y divide-linha">
                {lista.map((t: any) => {
                  const em = dados.dom.get(t.id);
                  return (
                    <li key={t.id}>
                      <button className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-painel2" onClick={() => setAberta({ t, mod })}>
                        <span className="text-2xl" aria-hidden>{em ? "✅" : "⬜"}</span>
                        <span className="min-w-0 flex-1">
                          <b className="block truncate">{t.nome_original || t.nome}</b>
                          <span className="block truncate text-xs text-suave">{t.nome_original ? `${t.nome} · ` : ""}{nomeGrupo(t.grupo).split(" (")[0]}</span>
                        </span>
                        <span className="shrink-0 text-xs text-suave">{em ? `dominada ${dataBR(String(em).slice(0, 10))}` : "falta"}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {anteriores.length > 0 && (
              <p className="border-t border-linha px-4 py-3 text-xs text-suave">
                Faixas que você já passou: {anteriores.filter((t: any) => dados.dom.has(t.id)).length} de {anteriores.length} técnicas marcadas como dominadas.
              </p>
            )}
          </section>
        );
      })}
      {aberta && <CartaoTecnica t={aberta.t} cor={corDe(aberta.mod, aberta.t.faixa)} modalidade={aberta.mod.nome} onFechar={() => setAberta(null)} />}
      <p className="text-center text-sm"><Link className="underline" href={`/${ctx.academia.slug}/app/tecnicas`}>📚 Ver todas as técnicas com vídeo</Link></p>
    </div>
  );
}

// ---------------------------------------------------------------- professor / admin
function VisaoEquipe({ mods }: { mods: any[] }) {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const [modId, setModId] = useState<string>(mods[0]?.id || "");
  const [alunos, setAlunos] = useState<any[] | null>(null);
  const [tecs, setTecs] = useState<any[]>([]);
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState<any>(null);              // aluno aberto
  const [faixaVer, setFaixaVer] = useState<string>("");   // faixa da matéria aberta (padrão: a próxima)
  const [dom, setDom] = useState<Map<string, string>>(new Map());
  const mod = mods.find((m) => m.id === modId);
  const faixas: string[] = useMemo(() => mod?.graduacoes || [], [mod]);

  async function carregar() {
    if (!modId) return;
    setAlunos(null);
    const [{ data: r, error }, { data: t }] = await Promise.all([
      sb.rpc("programa_turma", { p_academia: ctx.academia.id, p_modalidade: modId }),
      sb.from("tecnicas").select("*").eq("modalidade_id", modId).order("ordem"),
    ]);
    if (error) toast(error.message.includes("programa_turma") ? "Rode o supabase/ATUALIZAR-37.sql para usar o programa por faixa." : error.message, { tipo: "erro" });
    setAlunos(r || []); setTecs(t || []);
  }
  useEffect(() => { carregar(); setSel(null); }, [modId]); // eslint-disable-line

  async function abrir(a: any) {
    setSel(a); setFaixaVer(a.alvo || "");
    const { data } = await sb.from("tecnicas_dominadas").select("tecnica_id, em").eq("membro_id", a.membro_id);
    setDom(new Map((data || []).map((d: any) => [d.tecnica_id, d.em])));
  }
  async function alternar(t: any) {
    if (!sel) return;
    const tem = dom.has(t.id);
    const novo = new Map(dom);
    if (tem) novo.delete(t.id); else novo.set(t.id, new Date().toISOString());
    setDom(novo);
    const { error } = tem
      ? await sb.from("tecnicas_dominadas").delete().eq("membro_id", sel.membro_id).eq("tecnica_id", t.id)
      : await sb.from("tecnicas_dominadas").insert({ membro_id: sel.membro_id, tecnica_id: t.id, academia_id: ctx.academia.id, marcado_por: ctx.membroId });
    if (error) { setDom(dom); return toast(error.message, { tipo: "erro" }); }
    atualizarContagem(novo);
  }
  async function marcarTodas(lista: any[]) {
    if (!sel) return;
    const faltam = lista.filter((t) => !dom.has(t.id));
    if (!faltam.length) return;
    const { error } = await sb.from("tecnicas_dominadas").insert(faltam.map((t) => ({ membro_id: sel.membro_id, tecnica_id: t.id, academia_id: ctx.academia.id, marcado_por: ctx.membroId })));
    if (error) return toast(error.message, { tipo: "erro" });
    const novo = new Map(dom); faltam.forEach((t) => novo.set(t.id, new Date().toISOString()));
    setDom(novo); atualizarContagem(novo);
    toast(`${faltam.length} técnica(s) marcada(s) ✓`, { tipo: "ok" });
  }
  // atualiza a barra do aluno na lista sem recarregar tudo
  function atualizarContagem(novo: Map<string, string>) {
    if (!sel?.alvo) return;
    const feitas = tecs.filter((t) => t.faixa === sel.alvo && novo.has(t.id)).length;
    setAlunos((l) => (l || []).map((x) => (x.membro_id === sel.membro_id ? { ...x, feitas } : x)));
  }

  const t = busca.trim().toLowerCase();
  const lista = (alunos || []).filter((a) => !t || String(a.nome).toLowerCase().includes(t));
  const daFaixa = tecs.filter((x) => x.faixa === faixaVer);
  const semMateria = alunos && tecs.filter((x) => x.faixa).length === 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-extrabold">🎯 Programa por faixa</h1>
          <p className="text-suave">Marque as técnicas que cada aluno já domina. Ele acompanha o progresso no app.</p>
        </div>
        <Link href={`/${ctx.academia.slug}/app/tecnicas`} className="btn-sec text-sm">📚 Cadastrar técnicas</Link>
      </div>
      {mods.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {mods.map((m) => <button key={m.id} className="chip py-2" onClick={() => setModId(m.id)} style={m.id === modId ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>{m.nome}</button>)}
        </div>
      )}
      {semMateria && <Vazio icone="📚" titulo={`Sem matéria de ${mod?.nome || "esta modalidade"} ainda`} texto="Cadastre as técnicas com a faixa do exame (ex.: “Exame para faixa Azul”). Elas viram o programa de cada aluno." acao={{ rotulo: "Cadastrar técnicas", href: `/${ctx.academia.slug}/app/tecnicas` }} />}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section className="space-y-2">
          <input className="campo" type="search" placeholder="🔎 Buscar aluno" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar aluno" />
          {!alunos ? <Esqueleto tipo="lista" /> : !lista.length ? <p className="text-sm text-suave">Nenhum aluno com turma de {mod?.nome}.</p> : (
            <ul className="space-y-1.5">
              {lista.map((a) => {
                const pct = a.total ? Math.round((a.feitas / a.total) * 100) : 0;
                const ativo = sel?.membro_id === a.membro_id;
                return (
                  <li key={a.membro_id}>
                    <button onClick={() => abrir(a)} className={`flex w-full items-center gap-3 rounded-2xl p-2.5 text-left ${ativo ? "ring-2" : "bg-painel"}`} style={ativo ? { ["--tw-ring-color" as any]: "var(--cor)", background: "var(--color-painel)" } : undefined}>
                      <Avatar foto={a.foto_url} nome={a.nome} cor={corDe(mod, a.faixa)} grau={a.grau} faixa={a.faixa} modalidade={mod?.nome} tamanho={44} />
                      <span className="min-w-0 flex-1">
                        <b className="block truncate">{a.nome}</b>
                        <span className="block text-xs text-suave">{a.alvo ? `rumo à ${a.alvo.toLowerCase()}` : "última faixa"} · {a.total ? `${a.feitas}/${a.total}` : "sem matéria"}</span>
                        {a.total > 0 && <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-painel2"><span className="block h-full rounded-full" style={{ width: `${pct}%`, background: pct === 100 ? "var(--color-ok)" : "var(--cor)" }} /></span>}
                      </span>
                      {pct === 100 && <span title="Matéria completa">🎯</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="h-fit space-y-3 rounded-3xl bg-painel p-4 lg:sticky lg:top-4">
          {!sel ? <p className="text-suave">Toque num aluno para marcar as técnicas que ele já domina.</p> : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm text-suave">{mod?.nome} · faixa {String(sel.faixa || faixas[0] || "—").toLowerCase()}</p>
                  <h2 className="text-2xl font-extrabold">{sel.nome}</h2>
                </div>
                <select className="campo w-auto py-1.5 text-sm" value={faixaVer} onChange={(e) => setFaixaVer(e.target.value)} aria-label="Matéria de qual faixa">
                  {faixas.slice(1).map((f) => <option key={f} value={f}>Matéria da faixa {f.toLowerCase()}{f === sel.alvo ? " (próxima)" : ""}</option>)}
                </select>
              </div>
              {!daFaixa.length ? <p className="text-sm text-suave">Nenhuma técnica cadastrada para a faixa {faixaVer.toLowerCase()}.</p> : (
                <>
                  <p className="text-sm"><b>{daFaixa.filter((x) => dom.has(x.id)).length}</b> de {daFaixa.length} dominadas · <button className="underline" onClick={() => marcarTodas(daFaixa)}>marcar todas</button></p>
                  <ul className="grid gap-1.5 sm:grid-cols-2">
                    {daFaixa.map((x) => {
                      const on = dom.has(x.id);
                      return (
                        <li key={x.id}>
                          <button role="checkbox" aria-checked={on} onClick={() => alternar(x)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition"
                            style={{ background: on ? "color-mix(in srgb, var(--color-ok) 18%, transparent)" : "var(--color-painel2)" }}>
                            <span className="text-xl" aria-hidden>{on ? "✅" : "⬜"}</span>
                            <span className="min-w-0"><b className="block truncate">{x.nome_original || x.nome}</b>{x.nome_original && <span className="block truncate text-xs text-suave">{x.nome}</span>}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="text-xs text-suave">Quando a matéria da próxima faixa fica completa, o aluno recebe um aviso 🎯 no celular.</p>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
