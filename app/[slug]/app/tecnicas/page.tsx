"use client";
import { Vazio } from "@/components/Vazio";
import { comDesfazer, useMsg } from "@/lib/toast";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { CLASSIFICACOES, GRUPOS, nomeGrupo, ordemGrupo } from "@/lib/tecnicas";
import { FichasDrive } from "@/components/FichasDrive";
import { AbasTecnicas } from "@/components/AbasTecnicas";
import { CartaoTecnica, familiaDe } from "@/components/CartaoTecnica";

// Nome japonês de cada grupo do Gokyo
const GOKYO: Record<string, string> = { "1º grupo": "Dai-ikkyo", "2º grupo": "Dai-nikyo", "3º grupo": "Dai-sankyo", "4º grupo": "Dai-yonkyo", "5º grupo": "Dai-gokyo", "Shinmeisho": "Shinmeisho no waza" };
const PROJECAO = ["te-waza", "koshi-waza", "ashi-waza", "ma-sutemi", "yoko-sutemi"];
const SOLO = ["osaekomi-waza", "shime-waza", "kansetsu-waza", "katame-waza"];
const ORDEM_FAMILIA = ["Te-waza", "Koshi-waza", "Ashi-waza", "Ma-sutemi", "Yoko-sutemi", "Osaekomi", "Shime", "Kansetsu"];
const ehProjecao = (t: any) => t.grupo === "nage-waza" || PROJECAO.includes(t.classificacao);
const ehSolo = (t: any) => SOLO.includes(t.grupo) || SOLO.includes(t.classificacao);
const miniatura = (u?: string | null) => String(u || "").replace("sz=w1000", "sz=w600");
const sem = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Banco de técnicas por faixa: a "matéria" de cada exame, em cartões com a ficha
export default function Tecnicas() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const [mods, setMods] = useState<any[]>([]);
  const [modId, setModId] = useState("");
  const [lista, setLista] = useState<any[]>([]);
  const [carregou, setCarregou] = useState(false);
  const [minhas, setMinhas] = useState<Record<string, string>>({}); // modalidade → faixa atual (aluno)
  const [form, setForm] = useState<any>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [relacoes, setRelacoes] = useState<any[]>([]);
  const [novaRel, setNovaRel] = useState<any>({ tipo: "combinacao", alvo: "" });
  const [msg, setMsg] = useMsg();
  const [drive, setDrive] = useState(false);
  // filtros
  const [tipo, setTipo] = useState<"todas" | "projecoes" | "solo">("todas");
  const [busca, setBusca] = useState("");
  const [agrupar, setAgrupar] = useState("grupo");
  const [soFaixa, setSoFaixa] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);

  useEffect(() => {
    sb.from("modalidades").select("id, nome, graduacoes, cores_graduacoes").eq("academia_id", ctx.academia.id).eq("ativa", true).order("ordem")
      .then(({ data }) => { setMods(data || []); if (data?.[0]) setModId(data[0].id); });
    if (!ctx.equipe && ctx.meusAlunos[0]) {
      sb.from("graduacoes").select("modalidade_id, faixa, data").eq("membro_id", ctx.meusAlunos[0].id).order("data")
        .then(({ data }) => setMinhas(Object.fromEntries((data || []).map((g: any) => [g.modalidade_id, g.faixa]))));
    }
    try { const g = localStorage.getItem("ma_tec_agrupar"); if (g) setAgrupar(g); } catch { /* */ }
  }, []); // eslint-disable-line

  async function carregar() {
    if (!modId) return;
    const { data } = await sb.from("tecnicas").select("*").eq("modalidade_id", modId).order("ordem");
    setLista(data || []); setCarregou(true);
    const { data: rel } = await sb.from("tecnica_relacoes").select("*").eq("academia_id", ctx.academia.id);
    setRelacoes(rel || []);
  }
  async function addRelacao(t: any) {
    if (!novaRel.alvo) return;
    const { error } = await sb.from("tecnica_relacoes").insert({ academia_id: ctx.academia.id, tecnica_id: t.id, relacionada_id: novaRel.alvo, tipo: novaRel.tipo, observacao: novaRel.obs || null });
    setMsg(error ? error.message : ""); setNovaRel({ tipo: novaRel.tipo, alvo: "" }); carregar();
  }
  async function apagarRelacao(id: string) { await sb.from("tecnica_relacoes").delete().eq("id", id); carregar(); }
  const nomeTec = (id: string) => { const x = lista.find((t) => t.id === id); return x ? x.nome_original || x.nome : "(técnica bloqueada)"; };
  useEffect(() => { carregar(); setSoFaixa(""); }, [modId]); // eslint-disable-line

  const mod = mods.find((m) => m.id === modId);
  const faixas: string[] = useMemo(() => mod?.graduacoes || [], [mod]);
  const cor = useCallback((f?: string | null) => (f ? mod?.cores_graduacoes?.[faixas.indexOf(f)] : null) || null, [mod, faixas]);
  const idxFaixa = (f?: string | null) => (f ? faixas.indexOf(f) : -1);
  const minhaFaixa = minhas[modId];
  const minhaAlvo = minhaFaixa ? faixas[faixas.indexOf(minhaFaixa) + 1] : faixas[1];

  // ---------- filtro e agrupamento ----------
  const filtrada = useMemo(() => lista.filter((t) =>
    (tipo === "todas" || (tipo === "projecoes" ? ehProjecao(t) : ehSolo(t)))
    && (!soFaixa || t.faixa === soFaixa)
    && (!busca.trim() || sem(`${t.nome_original || ""} ${t.nome} ${t.conjunto || ""} ${familiaDe(t)}`).includes(sem(busca.trim())))),
  [lista, tipo, soFaixa, busca]);

  const grupos = useMemo(() => {
    const mapa = new Map<string, any[]>();
    const chave = (t: any) => agrupar === "faixa" ? (t.faixa || "")
      : agrupar === "familia" ? familiaDe(t)
      : agrupar === "az" ? "A–Z"
      : (t.conjunto || nomeGrupo(t.grupo).split(" (")[0]);
    for (const t of filtrada) mapa.set(chave(t), [...(mapa.get(chave(t)) || []), t]);
    const lista2 = Array.from(mapa.entries()).map(([k, ts]) => {
      // a faixa "do grupo": a que mais aparece nele
      const cont = new Map<string, number>();
      ts.forEach((t) => t.faixa && cont.set(t.faixa, (cont.get(t.faixa) || 0) + 1));
      const faixaGrupo = agrupar === "faixa" ? k : Array.from(cont.entries()).sort((a, b) => b[1] - a[1] || idxFaixa(a[0]) - idxFaixa(b[0]))[0]?.[0] || "";
      const itens = agrupar === "az" ? [...ts].sort((a, b) => sem(a.nome_original || a.nome).localeCompare(sem(b.nome_original || b.nome))) : ts;
      return { chave: k, faixa: faixaGrupo, itens, menor: Math.min(...ts.map((t) => (t.faixa ? idxFaixa(t.faixa) : -1))), ordem: Math.min(...ts.map((t) => t.ordem ?? 0)) };
    });
    return lista2.sort((a, b) => agrupar === "familia"
      ? (ORDEM_FAMILIA.indexOf(a.chave) < 0 ? 99 : ORDEM_FAMILIA.indexOf(a.chave)) - (ORDEM_FAMILIA.indexOf(b.chave) < 0 ? 99 : ORDEM_FAMILIA.indexOf(b.chave)) || a.chave.localeCompare(b.chave)
      : agrupar === "faixa" ? idxFaixa(a.chave) - idxFaixa(b.chave)
      : a.menor - b.menor || a.ordem - b.ordem || ordemGrupo(a.itens[0]?.grupo) - ordemGrupo(b.itens[0]?.grupo));
  }, [filtrada, agrupar]); // eslint-disable-line

  const emOrdem = useMemo(() => grupos.flatMap((g) => g.itens), [grupos]);
  const posAberta = emOrdem.findIndex((t) => t.id === aberta);
  const tAberta = posAberta >= 0 ? emOrdem[posAberta] : lista.find((t) => t.id === aberta);
  const tituloGrupo = (g: any) => {
    if (agrupar === "faixa") return g.chave ? `Faixa ${g.chave.toLowerCase()}` : "Todas as faixas";
    if (agrupar === "familia" || agrupar === "az") return g.chave;
    return [g.faixa ? `Faixa ${g.faixa.toLowerCase()}` : "", g.chave, GOKYO[g.chave]].filter(Boolean).join(" · ");
  };
  function mudarAgrupar(v: string) { setAgrupar(v); try { localStorage.setItem("ma_tec_agrupar", v); } catch { /* */ } }

  // ---------- equipe: cadastro, importação e cópia ----------
  async function salvar() {
    if (!form?.nome || !form?.grupo) return setMsg("Preencha o nome e o grupo.");
    const dados = { academia_id: ctx.academia.id, modalidade_id: modId, faixa: form.faixa || null, grupo: form.grupo, nome: form.nome,
      nome_original: form.nome_original || null, descricao: form.descricao || null, video_url: form.video_url || null, ordem: Number(form.ordem || 0),
      imagem_url: form.imagem_url || null, classificacao: form.classificacao || null, conjunto: form.conjunto || null, kana: form.kana || null };
    const { error } = form.id ? await sb.from("tecnicas").update(dados).eq("id", form.id) : await sb.from("tecnicas").insert(dados);
    setMsg(error ? error.message : "Técnica salva."); setForm(null); carregar();
  }
  function apagar(t: any) {
    const antes = lista;
    setLista((l) => l.filter((x) => x.id !== t.id)); setAberta(null);
    comDesfazer(`“${t.nome_original || t.nome}” apagada.`, () => sb.from("tecnicas").delete().eq("id", t.id), { aoDesfazer: () => setLista(antes) });
  }
  // Importa uma lista colada (planilha/CSV): faixa;grupo;nome;nome original;descrição;vídeo
  async function importar() {
    if (!csv) return;
    const linhas = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const sep = linhas[0]?.includes(";") ? ";" : linhas[0]?.includes("\t") ? "\t" : ",";
    const dados = linhas
      .map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, "")))
      .filter((c) => c[2] && !/^nome$/i.test(c[2]))
      .map((c, i) => ({
        academia_id: ctx.academia.id, modalidade_id: modId, faixa: c[0] || null, grupo: (c[1] || "outro").toLowerCase(),
        nome: c[2], nome_original: c[3] || null, descricao: c[4] || null, video_url: c[5] || null, ordem: i + 1,
      }));
    if (!dados.length) return setMsg("Nenhuma linha válida encontrada.");
    const { error } = await sb.from("tecnicas").insert(dados);
    setMsg(error ? error.message : `${dados.length} técnicas importadas.`); setCsv(null); carregar();
  }
  // Copiar o programa para outra academia em que você também é admin (ex.: projeto social)
  const [copia, setCopia] = useState<any>(null);
  async function abrirCopia() {
    const { data } = await sb.from("modalidades").select("id, nome, academias(nome)").neq("academia_id", ctx.academia.id);
    setCopia({ destinos: data || [], destino: "" });
  }
  async function copiar() {
    if (!copia?.destino) return;
    const { data, error } = await sb.rpc("copiar_tecnicas", { p_origem: modId, p_destino: copia.destino, p_substituir: !!copia.substituir });
    setMsg(error ? error.message : `${data} técnicas copiadas.`); setCopia(null);
  }

  // Combinações, contragolpes e botões da equipe, dentro do cartão aberto
  const extrasDoCartao = (t: any) => (
    <div className="mt-4 space-y-3 text-sm">
      {["combinacao", "contragolpe"].map((tp) => {
        const rs = relacoes.filter((r) => r.tecnica_id === t.id && r.tipo === tp);
        if (!rs.length) return null;
        return (
          <div key={tp}>
            <p className="text-xs font-semibold uppercase tracking-wide text-suave">{tp === "combinacao" ? "🔗 Combina com" : "↩️ Contragolpes"}</p>
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {rs.map((r) => (
                <li key={r.id} className="chip gap-1.5">
                  <button className="underline-offset-2 hover:underline" onClick={() => setAberta(r.relacionada_id)}>{nomeTec(r.relacionada_id)}</button>
                  {r.observacao ? <span className="text-suave">· {r.observacao}</span> : null}
                  {ctx.equipe && <button className="text-xs text-suave" onClick={() => apagarRelacao(r.id)} aria-label="Tirar">✕</button>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {ctx.equipe && (
        <>
          <div className="grid gap-1.5 rounded-xl border border-linha p-2 sm:grid-cols-[auto_1fr_1fr_auto]">
            <select className="campo py-1.5 text-xs" value={novaRel.tipo} onChange={(e) => setNovaRel({ ...novaRel, tipo: e.target.value })} aria-label="Tipo de ligação">
              <option value="combinacao">Combina com</option><option value="contragolpe">Contragolpe</option>
            </select>
            <select className="campo py-1.5 text-xs" value={novaRel.alvo} onChange={(e) => setNovaRel({ ...novaRel, alvo: e.target.value })} aria-label="Técnica">
              <option value="">Escolha a técnica…</option>
              {lista.filter((x) => x.id !== t.id && !["taiso", "ukemi"].includes(x.grupo)).map((x) => <option key={x.id} value={x.id}>{x.nome_original || x.nome}</option>)}
            </select>
            <input className="campo py-1.5 text-xs" placeholder="Observação (opcional)" value={novaRel.obs || ""} onChange={(e) => setNovaRel({ ...novaRel, obs: e.target.value })} />
            <button className="btn-sec px-3 py-1.5 text-xs" onClick={() => addRelacao(t)}>+ Ligar</button>
          </div>
          <div className="flex gap-3">
            <button className="underline" onClick={() => { setForm({ ...t }); setAberta(null); window.scrollTo({ top: 0, behavior: "smooth" }); }}>✏️ editar</button>
            <button className="text-suave underline" onClick={() => apagar(t)}>apagar</button>
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <AbasTecnicas />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-extrabold">{ctx.equipe ? "Técnicas" : "Matéria da faixa"}</h1>
        {ctx.equipe && (
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={() => setForm({ grupo: "nage-waza", faixa: faixas[1] || "" })}>Nova técnica</button>
            <button className="btn-sec" onClick={() => setCsv("")}>Importar lista</button>
            {ctx.admin && <button className="btn-sec" onClick={() => setDrive(!drive)}>📥 Fichas do Drive</button>}
            {ctx.admin && <button className="btn-sec" onClick={abrirCopia}>Copiar para outra academia</button>}
          </div>
        )}
      </div>

      {mods.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {mods.map((m) => (
            <button key={m.id} className="chip py-2" onClick={() => setModId(m.id)} style={m.id === modId ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>{m.nome}</button>
          ))}
        </div>
      )}
      {msg && <p className="text-sm text-suave">{msg}</p>}

      {copia && (
        <section className="space-y-2 rounded-2xl border border-linha bg-painel p-4">
          <p className="font-semibold">Copiar as técnicas de {mod?.nome} para:</p>
          <select className="campo" value={copia.destino} onChange={(e) => setCopia({ ...copia, destino: e.target.value })}>
            <option value="">Escolha a academia e a modalidade…</option>
            {copia.destinos.map((d: any) => <option key={d.id} value={d.id}>{d.academias?.nome} — {d.nome}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" onChange={(e) => setCopia({ ...copia, substituir: e.target.checked })} /> Apagar as técnicas que já existem lá antes</label>
          <p className="text-xs text-suave">O conteúdo só vai para academias em que você também é admin. Ninguém de fora vê suas técnicas.</p>
          <div className="flex gap-2"><button className="btn" onClick={copiar}>Copiar</button><button className="btn-sec" onClick={() => setCopia(null)}>Cancelar</button></div>
        </section>
      )}

      {drive && ctx.admin && <FichasDrive tecnicas={lista} onPronto={carregar} onFechar={() => setDrive(false)} />}
      {csv !== null && (
        <section className="space-y-2 rounded-2xl border border-linha bg-painel p-4">
          <p className="font-semibold">Importar técnicas para {mod?.nome}</p>
          <p className="text-sm text-suave">Cole da planilha (uma técnica por linha), na ordem: <b>faixa ; grupo ; nome ; nome original ; descrição ; link do vídeo</b>. Faixa vazia = vale para todas.</p>
          <textarea className="campo min-h-40 font-mono text-xs" placeholder={"Azul;nage-waza;Varrida no pé;De-ashi-harai;;https://youtu.be/...\n;ukemi;Queda para trás;Ushiro-ukemi;;"} value={csv} onChange={(e) => setCsv(e.target.value)} />
          <div className="flex gap-2"><button className="btn" onClick={importar}>Importar</button><button className="btn-sec" onClick={() => setCsv(null)}>Cancelar</button></div>
        </section>
      )}

      {form && (
        <section className="grid gap-2 rounded-2xl border border-linha bg-painel p-4 sm:grid-cols-2">
          <p className="font-semibold sm:col-span-2">{form.id ? `Editar ${form.nome_original || form.nome}` : "Nova técnica"}</p>
          <select className="campo" value={form.faixa || ""} onChange={(e) => setForm({ ...form, faixa: e.target.value })} aria-label="Faixa">
            <option value="">Todas as faixas (taiso, ukemi…)</option>
            {faixas.map((f) => <option key={f} value={f}>Exame para faixa {f}</option>)}
          </select>
          <select className="campo" value={form.grupo} onChange={(e) => setForm({ ...form, grupo: e.target.value })} aria-label="Grupo">
            {Object.entries(GRUPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input className="campo" placeholder="Nome original (ex.: O-soto-gari)" value={form.nome_original || ""} onChange={(e) => setForm({ ...form, nome_original: e.target.value })} />
          <input className="campo" placeholder="Nome em português" value={form.nome || ""} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
          <input className="campo sm:col-span-2" placeholder="Descrição / pontos de atenção" value={form.descricao || ""} onChange={(e) => setForm({ ...form, descricao: e.target.value })} />
          <input className="campo" placeholder="Link do vídeo (vazio = o app busca no YouTube)" value={form.video_url || ""} onChange={(e) => setForm({ ...form, video_url: e.target.value })} />
          <input className="campo" type="number" placeholder="Ordem" value={form.ordem ?? ""} onChange={(e) => setForm({ ...form, ordem: e.target.value })} />
          <select className="campo" value={form.classificacao || ""} onChange={(e) => setForm({ ...form, classificacao: e.target.value })} aria-label="Família">
            <option value="">Família (te-waza, ashi-waza…)</option>
            {Object.entries(CLASSIFICACOES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input className="campo" list="conjuntos" placeholder="Grupo (ex.: 1º grupo, Shinmeisho)" value={form.conjunto || ""} onChange={(e) => setForm({ ...form, conjunto: e.target.value })} />
          <datalist id="conjuntos">{["1º grupo", "2º grupo", "3º grupo", "4º grupo", "5º grupo", "6º grupo", "Shinmeisho", "Extras", "Katame-waza", "Kata"].map((c) => <option key={c} value={c} />)}</datalist>
          <input className="campo" placeholder="Escrita em japonês para o áudio (opcional)" value={form.kana || ""} onChange={(e) => setForm({ ...form, kana: e.target.value })} />
          <input className="campo" placeholder="Link da imagem/ficha da técnica (opcional)" value={form.imagem_url || ""} onChange={(e) => setForm({ ...form, imagem_url: e.target.value })} />
          <div className="flex gap-2 sm:col-span-2"><button className="btn" onClick={salvar}>Salvar</button><button className="btn-sec" onClick={() => setForm(null)}>Cancelar</button></div>
        </section>
      )}

      {!ctx.equipe && minhaAlvo && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl p-4 text-white" style={{ background: "var(--cor)" }}>
          <span>Sua faixa em {mod?.nome}: <b>{minhaFaixa || "—"}</b>. Sua matéria é a da faixa <b>{minhaAlvo}</b>.</span>
          <button className="rounded-xl bg-white/25 px-3 py-1.5 text-sm font-semibold" onClick={() => setSoFaixa(soFaixa === minhaAlvo ? "" : minhaAlvo)}>{soFaixa === minhaAlvo ? "Ver todas" : "Ver só a minha matéria"}</button>
        </div>
      )}

      {/* Abas, busca e agrupamento */}
      <div className="flex gap-1 rounded-2xl bg-painel p-1" role="tablist">
        {([["todas", "Todas"], ["projecoes", "Projeções"], ["solo", "Solo"]] as const).map(([k, v]) => (
          <button key={k} role="tab" aria-selected={tipo === k} onClick={() => setTipo(k)} className="flex-1 rounded-xl py-2.5 font-semibold"
            style={tipo === k ? { background: "var(--cor)", color: "#fff" } : { color: "var(--color-suave)" }}>{v}</button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="rotulo">Buscar técnica</span>
          <input className="campo" type="search" placeholder="Ex.: Kesa-gatame" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
        <label className="block"><span className="rotulo">Agrupar por</span>
          <select className="campo" value={agrupar} onChange={(e) => mudarAgrupar(e.target.value)}>
            <option value="grupo">Grupo (Gokyo e outros)</option>
            <option value="faixa">Faixa</option>
            <option value="familia">Família (te-waza, ashi-waza…)</option>
            <option value="az">Ordem alfabética</option>
          </select></label>
      </div>
      {soFaixa && <p className="text-sm">Mostrando só a faixa <b>{soFaixa.toLowerCase()}</b> · <button className="underline" onClick={() => setSoFaixa("")}>ver todas</button></p>}

      {grupos.map((g) => (
        <section key={g.chave || "geral"} className="overflow-hidden rounded-3xl bg-painel">
          <h2 className="flex items-center gap-3 px-4 py-3 text-xl font-extrabold" style={{ background: `color-mix(in srgb, ${cor(g.faixa) || "var(--cor)"} 22%, transparent)` }}>
            {agrupar !== "az" && <span className="inline-block h-6 w-6 shrink-0 rounded-full border-2 border-black/20" style={{ background: cor(g.faixa) || "var(--cor)" }} aria-hidden />}
            <span className="min-w-0 flex-1">{tituloGrupo(g)}</span>
            <span className="numero text-base text-suave">{g.itens.length}</span>
          </h2>
          <ul className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-3 lg:grid-cols-4">
            {g.itens.map((t: any) => {
              const c = cor(t.faixa);
              return (
                <li key={t.id}>
                  <button onClick={() => setAberta(t.id)} className="group relative block aspect-[4/3] w-full overflow-hidden rounded-2xl text-left"
                    style={{ background: t.imagem_url ? "#fff" : `linear-gradient(160deg, ${c || "var(--cor)"}, #1f2937)` }}>
                    {t.imagem_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={miniatura(t.imagem_url)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition group-hover:scale-105" />
                    )}
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3 pb-2.5 pt-10">
                      <b className="block truncate text-lg leading-tight text-white">{t.nome_original || t.nome}</b>
                      {t.faixa && <span className="flex items-center gap-1.5 text-sm text-white/90"><span className="inline-block h-2.5 w-2.5 rounded-full border border-white/40" style={{ background: c || "#999" }} />Faixa {String(t.faixa).toLowerCase()}</span>}
                    </span>
                    {t.video_url && <span className="absolute right-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white">▶ vídeo</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {lista.length > 0 && !grupos.length && <Vazio compacto icone="🔎" titulo="Nenhuma técnica com esse filtro" texto="Tente outra palavra ou outra faixa." />}
      {carregou && !lista.length && <Vazio icone="🥋" titulo={`Nenhuma técnica de ${mod?.nome || "esta modalidade"} ainda`} texto={ctx.equipe ? "Cole a lista do programa de faixas em “Importar lista” ou cadastre uma por uma em “Nova técnica”. O vídeo do YouTube é achado sozinho." : "Quando o professor cadastrar as técnicas, elas aparecem aqui com vídeo."} />}

      {tAberta && (
        <CartaoTecnica t={tAberta} cor={cor(tAberta.faixa)} modalidade={mod?.nome} onFechar={() => setAberta(null)}
          onAnterior={posAberta > 0 ? () => setAberta(emOrdem[posAberta - 1].id) : undefined}
          onProxima={posAberta >= 0 && posAberta < emOrdem.length - 1 ? () => setAberta(emOrdem[posAberta + 1].id) : undefined}
          onFaixa={(f) => { setSoFaixa(f); setAgrupar("grupo"); setAberta(null); }}
          extra={extrasDoCartao(tAberta)} />
      )}
    </div>
  );
}
