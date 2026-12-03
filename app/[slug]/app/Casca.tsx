"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ProvedorCtx, type Ctx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { VerComo } from "@/components/VerComo";
import { FaixaTopo } from "@/components/FaixaTopo";
import { BoasVindas } from "@/components/BoasVindas";
import { Contrato } from "@/components/Contrato";
import { liberado } from "@/lib/planos";
import { BotaoWhats } from "@/components/BotaoWhats";
import { AceiteTermos } from "@/components/AceiteTermos";
import { InstalarApp } from "@/components/InstalarApp";
import { AberturaLogo, EfeitosTela } from "@/components/EfeitosTela";
import { efeitoDaTemporada } from "@/lib/efeitos";
import { EstiloFaixaCtx, type ModFaixa } from "@/lib/estiloFaixa";
import { cacheado } from "@/lib/cache";
import { Toasts } from "@/components/Toasts";
import { Comemoracao } from "@/components/Comemoracao";
import { PainelAcessibilidade } from "@/components/Acessibilidade";
import { supabaseNavegador as sbFaixa } from "@/lib/supabase/client";
import { BarraPiloto, ContasDoAparelho, EscolhaFamilia, useGuardaConta } from "@/components/TrocaConta";
import { removerConta } from "@/lib/contasSalvas";
import { BuscaRapida } from "@/components/BuscaRapida";
import { AvisoTeste } from "@/components/AvisoTeste";
import { TrocarAcademia } from "@/components/TrocarAcademia";
import { emGrupos, montarMenu } from "@/lib/menu";
import { estiloConteudo, estiloMenu, modoDoFundo } from "@/lib/coresTema";

export function Casca({ ctx, cor, naoLidas, vendoComo, verComoNivel = "", outras = [], familia = null, children }: { ctx: Ctx; cor: string; naoLidas: number; vendoComo?: any; verComoNivel?: string; outras?: any[]; familia?: any; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  useGuardaConta(vendoComo ? null : ctx.perfil, ctx.academia.slug);
  const [mais, setMais] = useState(false);
  // faixas de cada modalidade (desenho, 2ª cor, graus coloridos do judô). Fica guardado entre as telas.
  const [modsFaixa, setModsFaixa] = useState<ModFaixa[]>([]);
  useEffect(() => {
    let vivo = true;
    cacheado(`faixas:${ctx.academia.id}`, 10 * 60_000, async () => {
      const sb = sbFaixa();
      let r: any = await sb.from("modalidades").select("nome, graduacoes, cores_graduacoes, estilo_grau, faixas_info").eq("academia_id", ctx.academia.id).order("ordem");
      if (r.error) r = await sb.from("modalidades").select("nome, graduacoes, cores_graduacoes").eq("academia_id", ctx.academia.id).order("ordem"); // banco sem o ATUALIZAR-36
      return (r.data || []).map((m: any) => ({ nome: m.nome, estilo_grau: m.estilo_grau || null, graduacoes: m.graduacoes || [], cores: m.cores_graduacoes || [], info: Array.isArray(m.faixas_info) ? m.faixas_info : [] }));
    }).then((l) => { if (vivo) setModsFaixa(l); });
    return () => { vivo = false; };
  }, [ctx.academia.id]);
  const coresFaixas = modsFaixa.map((m) => m.cores);

  // lembra a última academia aberta (o app instalado abre direto nela)
  useEffect(() => { try { localStorage.setItem("ma_ultima_academia", ctx.academia.slug); } catch { /* */ } }, [ctx.academia.slug]);
  // Modo claro/escuro escolhido pela pessoa (vale só neste aparelho); "" = o da academia
  const [meuTema, setMeuTema] = useState("");
  useEffect(() => { try { setMeuTema(localStorage.getItem("ma_tema") || ""); } catch { /* */ } }, []);
  // fundo escolhido pela academia (Personalizar → Visual) decide se o app é claro ou escuro
  const modoAcademia = modoDoFundo(ctx.academia) || ctx.academia.tema?.modo || "escuro";
  const modo = meuTema || modoAcademia;
  const corPropria = !meuTema || meuTema === modoAcademia; // a pessoa não trocou o modo no aparelho
  function trocarTema() {
    const prox = modo === "escuro" ? "claro" : "escuro";
    setMeuTema(prox);
    try { localStorage.setItem("ma_tema", prox); } catch { /* */ }
  }
  // efeitos de tela: o da academia (ou da temporada) — cada pessoa pode desligar
  const tema = ctx.academia.tema || {};
  const efeito = (tema.efeito_temporada && efeitoDaTemporada()) || tema.efeito || "nenhum";
  const [efeitosOff, setEfeitosOff] = useState(false);
  useEffect(() => { try { setEfeitosOff(localStorage.getItem("ma_efeitos") === "off"); } catch { /* */ } }, []);
  function alternarEfeitos() {
    const off = !efeitosOff; setEfeitosOff(off);
    try { localStorage.setItem("ma_efeitos", off ? "off" : "on"); } catch { /* */ }
    window.dispatchEvent(new Event("ma-efeitos"));
  }
  const BotaoEfeitos = ({ className = "" }: { className?: string }) => efeito === "nenhum" ? null : (
    <button onClick={alternarEfeitos} className={className}>{efeitosOff ? "✨ Ligar efeitos" : "✨ Desligar efeitos"}</button>
  );
  const BotaoTema = ({ className = "" }: { className?: string }) => (
    <button onClick={trocarTema} className={className} aria-label="Trocar modo claro/escuro">{modo === "escuro" ? "☀️ Modo claro" : "🌙 Modo escuro"}</button>
  );
  const base = `/${ctx.academia.slug}/app`;

  // Menu: o que esta pessoa pode ver, na ordem que a academia escolheu (Personalizar → Menu).
  // O que está escondido do menu continua achável pela busca.
  const { visiveis: itens, todos: todasTelas } = montarMenu(ctx, base);

  function verComo(valor: string) {
    document.cookie = `ver_como=${valor}; path=/; max-age=${valor ? 7200 : 0}`;
    router.replace(base);
    router.refresh();
  }

  const ativo = (h: string) => (h === base ? path === base : path.startsWith(h));
  const principais = itens.slice(0, 4);

  async function sair() {
    const sb = supabaseNavegador();
    const { data: { session } } = await sb.auth.getSession();
    removerConta(session?.user?.email); // sai também da lista de contas deste aparelho
    await sb.auth.signOut({ scope: "local" });
    router.replace("/login");
  }

  return (
    <ProvedorCtx value={ctx}>
    <EstiloFaixaCtx.Provider value={{ estilo: ctx.academia.estilo_grau || "barra", cores: coresFaixas, mods: modsFaixa }}>
      <div style={{ ["--cor" as any]: cor, ...estiloConteudo(ctx.academia, !corPropria) } as any} className="min-h-dvh bg-fundo text-texto md:flex"
        data-modo={modo} data-fonte={ctx.academia.tema?.fonte || "esportiva"}>
        {!vendoComo && <BoasVindas perfil={ctx.perfil} academia={ctx.academia} equipe={ctx.equipe} />}
        <Toasts />
        {!vendoComo && <Comemoracao academia={ctx.academia} cor={cor} perfilId={ctx.perfil?.id} />}
        <EfeitosTela tipo={efeito} logo={ctx.academia.logo_url} />
        {tema.abertura && <AberturaLogo logo={ctx.academia.logo_url} nome={ctx.academia.nome} cor={cor} />}
        <AceiteTermos />
        <Contrato ctx={ctx} />
        {!ctx.equipe && <BotaoWhats numero={ctx.academia.whatsapp} acima texto={`Oi! Sou aluno(a) da ${ctx.academia.nome}.`} rotulo={`Falar com a ${ctx.academia.nome}`} />}
        {/* Lateral (computador) */}
        <aside style={estiloMenu(ctx.academia, !corPropria) as any} className="nao-imprimir sticky top-0 hidden h-dvh w-60 shrink-0 lg:w-64 flex-col border-r border-linha bg-painel p-4 text-texto md:flex">
          <TrocarAcademia atual={{ ...ctx.academia, cor }} outras={outras} base={base} />
          <FaixaTopo academia={ctx.academia} cor={cor} altura={6} className="mb-3 mt-2" />
          <nav className="flex-1 space-y-1 overflow-y-auto">
            {emGrupos(itens).map((gr) => (
              <div key={gr.nome || "topo"} className={gr.nome ? "pt-2" : ""}>
                {gr.nome && <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-suave/70">{gr.nome}</p>}
                {gr.itens.map((i) => (
                  <Link key={i.href} href={i.href}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2 ${ativo(i.href) ? "bg-painel2 font-semibold" : "text-suave hover:bg-painel2/60"}`}>
                    <span aria-hidden>{i.icone}</span>{i.rotulo}
                    {i.rotulo === "Notificações" && naoLidas > 0 && <span className="ml-auto rounded-full bg-erro px-2 text-xs text-white">{naoLidas}</span>}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
          <div className="border-t border-linha pt-3 text-sm">
            <Link href={`${base}/perfil`} className="flex items-center gap-2 rounded-xl p-1 hover:bg-painel2" title="Minha conta">
              {ctx.perfil?.foto_url
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={ctx.perfil.foto_url} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-painel2">👤</span>}
              <span className="min-w-0"><b className="block truncate">{ctx.perfil?.nome}</b><span className="block text-xs text-suave">Minha conta{ctx.perfil?.trocar_senha ? " · 🔐 senha pendente" : ""}</span></span>
            </Link>
            <p className="text-suave">{ctx.papeis.map((p) => ({ admin: "Admin", professor: "Professor", aluno: "Aluno", responsavel: "Responsável" } as any)[p]).join(" · ")}</p>
            {verComoNivel && <VerComo academiaId={ctx.academia.id} nivel={verComoNivel as any} onEscolher={verComo} className="mt-2 text-suave" />}
            {ctx.master && <Link href="/master" className="mt-1 block text-suave underline">Painel master</Link>}
            <Link href="/" className="mt-1 block text-suave underline">🏠 Todas as academias</Link>
            {!vendoComo && <ContasDoAparelho className="mt-2" />}
            <InstalarApp className="mt-1 block text-suave underline" />
            <BotaoTema className="mt-1 block text-suave underline" />
            <PainelAcessibilidade className="mt-1 block text-suave underline" />
            <BotaoEfeitos className="mt-1 block text-suave underline" />
            <button onClick={sair} className="mt-1 block text-suave underline">Sair</button>
          </div>
        </aside>

        {/* Topo (celular) */}
        <div className="flex-1">
          <header className="nao-imprimir sticky top-0 z-20 flex items-center justify-between border-b border-linha bg-fundo/95 px-4 pb-3 pt-[max(.75rem,env(safe-area-inset-top))] backdrop-blur md:hidden">
            <TrocarAcademia atual={{ ...ctx.academia, cor }} outras={outras} base={base} className="flex-1" />
            <span className="flex items-center gap-1">
            {ctx.equipe && <BuscaRapida academiaId={ctx.academia.id} base={base} telas={todasTelas} className="p-1 text-xl" />}
            <Link href={`${base}/notificacoes`} className="relative p-1 text-xl" aria-label="Notificações">
              🔔{naoLidas > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-erro px-1.5 text-[10px] text-white">{naoLidas}</span>}
            </Link>
            </span>
          </header>
          {/* Topo (computador): busca e notificações à direita, em todas as telas */}
          <div className="nao-imprimir sticky top-0 z-20 hidden items-center justify-end gap-2 border-b border-linha bg-fundo/90 px-6 py-2 backdrop-blur md:flex lg:px-8">
            {ctx.equipe && <BuscaRapida academiaId={ctx.academia.id} base={base} telas={todasTelas} atalho className="campo w-72 py-1.5 text-left text-sm text-suave" />}
            <Link href={`${base}/notificacoes`} className="relative rounded-xl px-2 py-1 text-xl hover:bg-painel" aria-label="Notificações">
              🔔{naoLidas > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-erro px-1.5 text-[10px] text-white">{naoLidas}</span>}
            </Link>
          </div>

          {vendoComo && (
            <div className="nao-imprimir flex items-center justify-between gap-2 bg-alerta px-4 py-2 text-sm font-semibold text-black">
              <span>👁️ Vendo como {vendoComo.tipo || "aluno"}: {vendoComo.nome}</span>
              <span className="flex flex-wrap items-center gap-3">
                <button className="underline md:hidden" onClick={() => setMais(true)}>Trocar</button>
                <button className="underline" onClick={() => verComo("")}>Voltar para a minha visão</button>
              </span>
            </div>
          )}
          <BarraPiloto slug={ctx.academia.slug} />
          <main className="mx-auto max-w-5xl px-4 pb-32 pt-5 md:px-6 md:pb-12 md:pt-6 lg:px-8 lg:pt-8"><EscolhaFamilia familia={familia} />{ctx.equipe && <AvisoTeste academia={ctx.academia} />}{children}</main>
        </div>

        {/* Menu de baixo (celular) */}
        <nav style={estiloMenu(ctx.academia, !corPropria) as any} className="nao-imprimir fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-linha bg-painel pb-[env(safe-area-inset-bottom)] text-texto md:hidden">
          {principais.map((i) => (
            <Link key={i.href} href={i.href} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${ativo(i.href) ? "text-texto" : "text-suave"}`}>
              <span className="text-xl" aria-hidden>{i.icone}</span>{i.rotulo.split(" ")[0]}
              {ativo(i.href) && <span className="h-1 w-6 rounded-full" style={{ background: cor }} />}
            </Link>
          ))}
          <button onClick={() => setMais(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] text-suave">
            <span className="text-xl" aria-hidden>☰</span>Mais
          </button>
        </nav>

        {mais && (
          <div className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={() => setMais(false)}>
            <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-3xl bg-painel p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
              <div className="sticky -top-5 z-10 -mx-5 -mt-5 mb-3 flex items-center justify-between bg-painel px-5 pb-2 pt-4">
                <span className="mx-auto h-1.5 w-12 rounded-full bg-linha" aria-hidden />
                <button className="absolute right-4 top-3 rounded-full bg-painel2 px-3 py-1 text-sm" onClick={() => setMais(false)} aria-label="Fechar menu">✕</button>
              </div>
              {!vendoComo && (
                <Link href={`${base}/perfil`} onClick={() => setMais(false)} className="mb-3 flex items-center gap-3 rounded-2xl bg-painel2 p-3">
                  {ctx.perfil?.foto_url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={ctx.perfil.foto_url} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
                    : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-painel text-xl">👤</span>}
                  <span className="min-w-0 flex-1"><b className="block truncate">{ctx.perfil?.apelido || ctx.perfil?.nome}</b><span className="block text-sm text-suave">Minha conta: dados, foto, senha e Google{ctx.perfil?.trocar_senha ? " · 🔐 senha pendente" : ""}</span></span>
                  <span aria-hidden>→</span>
                </Link>
              )}
              {emGrupos(itens.slice(4)).map((gr) => (
                <div key={gr.nome || "topo"} className="mb-3">
                  {gr.nome && <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-suave">{gr.nome}</p>}
                  <div className="grid grid-cols-3 gap-2">
                    {gr.itens.map((i) => (
                      <Link key={i.href} href={i.href} onClick={() => setMais(false)} className="flex flex-col items-center gap-1 rounded-2xl bg-painel2 p-3 text-center text-sm">
                        <span className="text-2xl" aria-hidden>{i.icone}</span>{i.rotulo}
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
              {outras.length > 0 && (
                <div className="mt-4 space-y-2">
                  {outras.map((a: any) => <Link key={a.slug} href={`/${a.slug}/app`} onClick={() => setMais(false)} className="btn-sec w-full">↔ {a.nome}</Link>)}
                </div>
              )}
              {verComoNivel && <VerComo academiaId={ctx.academia.id} nivel={verComoNivel as any} onEscolher={(v) => { setMais(false); verComo(v); }} className="mt-4 rounded-2xl bg-painel2 p-3 font-semibold" />}
              {ctx.master && <Link href="/master" onClick={() => setMais(false)} className="btn-sec mt-2 w-full">🛠️ Painel master</Link>}
              <Link href="/" onClick={() => setMais(false)} className="btn-sec mt-2 w-full">🏠 Todas as academias</Link>
              {!vendoComo && <ContasDoAparelho className="mt-3 rounded-2xl bg-painel p-1" />}
              <InstalarApp className="btn mt-2 w-full" />
              <BotaoTema className="btn-sec mt-2 w-full" />
              <PainelAcessibilidade className="btn-sec mt-2 w-full" />
              <BotaoEfeitos className="btn-sec mt-2 w-full" />
              <button onClick={sair} className="btn-sec mt-2 w-full">Sair</button>
            </div>
          </div>
        )}
      </div>
    </EstiloFaixaCtx.Provider>
    </ProvedorCtx>
  );
}
