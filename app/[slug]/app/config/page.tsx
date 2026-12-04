"use client";
import Link from "next/link";
import { ColarImagem } from "@/components/ColarImagem";
import { SeletorFoto } from "@/components/RecortarFoto";
import { comprimir } from "@/lib/imagem";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { Backup } from "@/components/Backup";
import { Faixa } from "@/components/Faixa";
import { ESTILOS_FAIXA_TOPO, FaixaTopo, estiloFaixaTopo } from "@/components/FaixaTopo";
import { EFEITOS } from "@/components/EfeitosTela";
import { EditorMenu } from "@/components/EditorMenu";
import { ConfigPixAuto } from "@/components/ConfigPixAuto";
import { AprovarDepoimentos } from "@/components/Depoimentos";
import { AcessosSensiveis } from "@/components/AcessosSensiveis";
import { liberado, planoMinimoNome, rotuloPlano } from "@/lib/planos";
import { PALETAS, coresDa, escura, textoSobre } from "@/lib/coresTema";

const MODULOS: [string, string][] = [
  ["sobre", "Sobre nós"], ["propaganda", "Propagandas"], ["calendario", "Calendário"], ["avisos", "Avisos"],
  ["ranking", "Ranking"], ["feed", "Feed"], ["materiais", "Material de apoio"], ["mensalidades", "Mensalidades"],
  ["carteirinha", "Carteirinha"], ["campeonatos", "Campeonatos"], ["aula_experimental", "Aula experimental"], ["feedback", "Sugestões"],
  ["galeria", "Galeria (Google Drive)"], ["cadastro_online", "Cadastro online pelo aluno"], ["pre_checkin", "Pré-check-in (vou na aula)"],
  ["sequencia", "🔥 Sequência de treinos e conquistas no início"], ["programa", "🎯 Programa técnico por faixa"], ["loja", "🛍️ Lojinha"],
];

const FONTES: [string, string, string][] = [
  ["esportiva", "Esportiva", "'Barlow Condensed', sans-serif"],
  ["impacto", "Impacto", "'Bebas Neue', sans-serif"],
  ["tecnologica", "Tecnológica", "'Russo One', sans-serif"],
  ["simples", "Simples", "Barlow, sans-serif"],
  ["moderna", "Moderna", "system-ui, sans-serif"],
  ["classica", "Clássica", "Merriweather, Georgia, serif"],
  ["arredondada", "Arredondada", "Nunito, ui-rounded, sans-serif"],
];

const ABAS: [string, string][] = [
  ["perfil", "🏠 Perfil"], ["visual", "🎨 Visual"], ["cobranca", "💳 Mensalidades"],
  ["regras", "✅ Chamada e avisos"], ["menu", "📱 Menu e funções"], ["docs", "📄 Contrato e backup"],
];

export default function Config() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const router = useRouter();
  const params = useSearchParams();
  const [aba, setAba] = useState(params.get("aba") || "perfil");
  const [a, setA] = useState<any>(ctx.academia);
  const [msg, setMsg] = useState("");
  const [mudou, setMudou] = useState(false);
  const [logo, setLogo] = useState<File | null>(null);
  const [capa, setCapa] = useState<File | null>(null);
  const [banners, setBanners] = useState<any[]>([]);
  const [aceites, setAceites] = useState<number | null>(null);
  useEffect(() => {
    if (!a.contrato_versao) return;
    sb.from("consentimentos").select("id", { count: "exact", head: true }).eq("academia_id", a.id).eq("tipo", "contrato").eq("versao_termo", a.contrato_versao)
      .then(({ count }) => setAceites(count || 0));
  }, []); // eslint-disable-line
  const [novoBanner, setNovoBanner] = useState<any>(null);

  async function carregarBanners() {
    const { data } = await sb.from("propagandas").select("*").eq("academia_id", a.id).order("ordem");
    setBanners(data || []);
  }
  useEffect(() => { carregarBanners(); }, []); // eslint-disable-line

  // link do Google Maps (até o curto maps.app.goo.gl) → latitude, longitude, endereço e cidade
  async function pegarDoMaps() {
    if (!a.maps_url) return setMsg("Cole o link do Google Maps primeiro.");
    setMsg("Buscando o endereço no link…");
    const r = await fetch("/api/maps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: a.maps_url }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(j.erro || "Não consegui ler o link.");
    muda("latitude", String(j.latitude)); muda("longitude", String(j.longitude));
    if (j.endereco && !a.endereco) muda("endereco", j.endereco);
    if (j.cidade && !a.cidade) muda("cidade", j.cidade);
    setMsg(`📍 Localização encontrada${j.endereco ? `: ${j.endereco}` : ""}. Confira e clique em Salvar.`);
  }

  async function enviar(arq: File, nome: string) {
    const caminho = `${a.id}/${nome}-${Date.now()}.${arq.name.split(".").pop()}`;
    const up = await sb.storage.from("publico").upload(caminho, await comprimir(arq));
    if (up.error) { setMsg("Não foi possível enviar a imagem: " + up.error.message); return null; }
    return sb.storage.from("publico").getPublicUrl(caminho).data.publicUrl;
  }
  async function salvarBanner() {
    if (!novoBanner?.arquivo) return setMsg("Escolha a imagem do banner.");
    const url = await enviar(novoBanner.arquivo, "banner");
    if (!url) return;
    await sb.from("propagandas").insert({ academia_id: a.id, titulo: novoBanner.titulo || null, texto: novoBanner.texto || null, link: novoBanner.link || null, imagem_url: url, ordem: banners.length + 1 });
    setNovoBanner(null); carregarBanners();
  }
  async function alternarBanner(b: any) { await sb.from("propagandas").update({ ativa: !b.ativa }).eq("id", b.id); carregarBanners(); }
  async function apagarBanner(b: any) { if (confirm("Apagar este banner?")) { await sb.from("propagandas").delete().eq("id", b.id); carregarBanners(); } }

  const muda = (k: string, v: any) => { setMudou(true); setA((x: any) => ({ ...x, [k]: v })); };
  const mudaTema = (extra: any) => muda("tema", { ...(a.tema || {}), ...extra });
  const cores = coresDa(a);
  const mudaCores = (c: any) => mudaTema({ cores_app: c });

  async function salvar() {
    setMsg("");
    let logo_url = a.logo_url, capa_url = a.capa_url;
    if (logo) { logo_url = await enviar(logo, "logo"); if (!logo_url) return; }
    if (capa) { capa_url = await enviar(capa, "capa"); if (!capa_url) return; }
    const { error } = await sb.from("academias").update({
      nome: a.nome, slogan: a.slogan, sobre: a.sobre, endereco: a.endereco, cidade: a.cidade,
      latitude: a.latitude ? Number(a.latitude) : null, longitude: a.longitude ? Number(a.longitude) : null,
      maps_url: a.maps_url, whatsapp: a.whatsapp, instagram: a.instagram, logo_url, capa_url, cnpj: a.cnpj || null,
      pix_chave: a.pix_chave || null, pix_nome: a.pix_nome || null, pix_cidade: a.pix_cidade || null,
      cores: { ...(a.cores || {}), primaria: a.cores?.primaria || "#7c3aed" },
      modulos: a.modulos, no_diretorio: a.no_diretorio,
      checkin_raio_m: Number(a.checkin_raio_m), tolerancia_atraso_min: Number(a.tolerancia_atraso_min),
      ...(a.checkin_gps !== undefined ? { checkin_gps: a.checkin_gps !== false, checkin_gps_auto: !!a.checkin_gps_auto } : {}),
      gerar_mensalidades_auto: !!a.gerar_mensalidades_auto, multa_pct: Number(a.multa_pct || 0), juros_mes_pct: Number(a.juros_mes_pct || 0),
      juros_dias_uteis: !!a.juros_dias_uteis, aviso_vencimento_dias: Number(a.aviso_vencimento_dias), cobrar_apos_dias: Number(a.cobrar_apos_dias),
      pendencia_apos_dias: Number(a.pendencia_apos_dias), alerta_mensalidades_atrasadas: Number(a.alerta_mensalidades_atrasadas),
      reengajar_dias: Number(a.reengajar_dias), lembrete_peso_semanal: !!a.lembrete_peso_semanal,
      professor_ve_mensalidades: !!a.professor_ve_mensalidades, professor_mexe_mensalidades: !!a.professor_ve_mensalidades && !!a.professor_mexe_mensalidades,
      mensalidade_por_professor: !!a.mensalidade_por_professor, repasse_pct: Math.min(100, Math.max(0, Number(a.repasse_pct || 0))),
      repasse_dia: Math.min(28, Math.max(1, Number(a.repasse_dia || 10))),
      estilo_grau: a.estilo_grau || "barra",
      tema: a.tema || {}, modos_chamada: a.modos_chamada || ["manual"], tipo: a.tipo || "academia", tecnicas_progressivas: !!a.tecnicas_progressivas, meta_estudo_semanal: Number(a.meta_estudo_semanal || 3),
      contrato_texto: a.contrato_texto || null, recompensa_indicacao: a.recompensa_indicacao || null,
      contrato_versao: (a.contrato_texto || "") !== (ctx.academia.contrato_texto || "") ? (a.contrato_texto ? new Date().toISOString().slice(0, 16) : null) : a.contrato_versao,
      alerta_dias_sem_vir: Number(a.alerta_dias_sem_vir), meta_semanal_padrao: Number(a.meta_semanal_padrao || 2), aviso_aniversario_dias: Number(a.aviso_aniversario_dias),
      ...(a.menu !== undefined ? { menu: a.menu } : {}),
    }).eq("id", a.id);
    setMsg(error ? (error.message.includes("menu") ? "Rode o ATUALIZAR-33.sql para salvar o menu." : error.message) : "✅ Alterações salvas.");
    if (!error) setMudou(false);
    router.refresh();
  }
  function irAba(k: string) {
    setAba(k);
    router.replace(`/${a.slug}/app/config?aba=${k}`, { scroll: false });
  }

  if (!ctx.admin) return <p className="text-suave">Só o admin personaliza a academia.</p>;

  const Titulo = ({ children }: { children: React.ReactNode }) => <h3 className="pt-2 text-xl font-bold">{children}</h3>;
  const Ajuda = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-suave">{children}</p>;

  return (
    <div className="space-y-5 pb-24">
      <div className="nao-imprimir flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-4xl font-extrabold">Personalizar academia</h1>
        <a href={`/${a.slug}/pagina`} target="_blank" className="btn-sec">👁️ Ver página pública</a>
      </div>

      <div className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0" role="tablist">
        {ABAS.map(([k, v]) => (
          <button key={k} role="tab" aria-selected={aba === k} onClick={() => irAba(k)}
            className="shrink-0 rounded-xl px-3 py-2 text-sm font-semibold"
            style={aba === k ? { background: "var(--cor)", color: "#fff" } : { background: "var(--color-painel)" }}>{v}</button>
        ))}
      </div>

      <section className="nao-imprimir space-y-4 rounded-2xl bg-painel p-4">
        {/* ============ PERFIL ============ */}
        {aba === "perfil" && (<>
          <h2 className="text-2xl font-bold">Perfil da academia</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="rotulo">Nome</label><input className="campo" value={a.nome || ""} onChange={(e) => muda("nome", e.target.value)} /></div>
            <div><label className="rotulo">Frase de apresentação</label><input className="campo" value={a.slogan || ""} onChange={(e) => muda("slogan", e.target.value)} /></div>
            <div className="sm:col-span-2"><label className="rotulo">Sobre nós</label><textarea className="campo min-h-28" value={a.sobre || ""} onChange={(e) => muda("sobre", e.target.value)} /></div>
            <div>
              <label className="rotulo">Logo</label>
              <div className="flex flex-wrap items-center gap-2">
                {a.logo_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.logo_url} alt="" className="h-12 w-12 rounded-lg object-contain" />
                )}
                <SeletorFoto rotulo="📁 Escolher logo" transparente onPronto={(f) => { setLogo(f); setMudou(true); }} />
                {logo && <span className="text-xs text-ok">✓ Nova logo pronta: salve.</span>}
              </div>
            </div>
            <div>
              <label className="rotulo">Foto de capa (topo da página)</label>
              <div className="flex flex-wrap items-center gap-2">
                {a.capa_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.capa_url} alt="" className="h-12 w-20 rounded-lg object-cover" />
                )}
                <input type="file" accept="image/*" className="campo min-w-0 flex-1" onChange={(e) => { setCapa(e.target.files?.[0] || null); setMudou(true); }} />
                <ColarImagem onImagem={(f) => { setCapa(f); setMudou(true); }} />
              </div>
            </div>
            <div><label className="rotulo">WhatsApp (com DDI e DDD)</label><input className="campo" placeholder="5524999999999" value={a.whatsapp || ""} onChange={(e) => muda("whatsapp", e.target.value)} /></div>
            <div><label className="rotulo">Instagram</label><input className="campo" placeholder="@academia" value={a.instagram || ""} onChange={(e) => muda("instagram", e.target.value)} /></div>
            <div><label className="rotulo">CNPJ (aparece no recibo)</label><input className="campo" value={a.cnpj || ""} onChange={(e) => muda("cnpj", e.target.value)} /></div>
          </div>

          <Titulo>Endereço e mapa</Titulo>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="rotulo">Endereço</label><input className="campo" value={a.endereco || ""} onChange={(e) => muda("endereco", e.target.value)} /></div>
            <div><label className="rotulo">Cidade</label><input className="campo" value={a.cidade || ""} onChange={(e) => muda("cidade", e.target.value)} /></div>
            <div className="sm:col-span-2"><label className="rotulo">Link do Google Maps</label><input className="campo" placeholder="Cole aqui o link (Compartilhar → Copiar link)" value={a.maps_url || ""} onChange={(e) => muda("maps_url", e.target.value)} onBlur={() => a.maps_url && (a.latitude == null || a.latitude === "") && pegarDoMaps()} /></div>
            <div><label className="rotulo">Latitude</label><input className="campo" value={a.latitude ?? ""} onChange={(e) => muda("latitude", e.target.value)} /></div>
            <div><label className="rotulo">Longitude</label><input className="campo" value={a.longitude ?? ""} onChange={(e) => muda("longitude", e.target.value)} /></div>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button className="btn-sec text-sm" onClick={() => navigator.geolocation?.getCurrentPosition(
                (p) => { muda("latitude", p.coords.latitude.toFixed(6)); muda("longitude", p.coords.longitude.toFixed(6)); setMsg("Localização preenchida. Clique em Salvar."); },
                () => setMsg("Não consegui pegar a localização. Libere o acesso no navegador."), { timeout: 12000 })}>📍 Estou na academia: usar minha localização</button>
              <button className="btn-sec text-sm" onClick={() => pegarDoMaps()}>🗺️ Pegar endereço do link do Google Maps</button>
            </div>
            <p className="text-xs text-suave sm:col-span-2">A latitude e a longitude fazem a academia aparecer no “Perto de mim” e no mapa, e são usadas no check-in por QR e pelo GPS.</p>
          </div>

          <Titulo>Tipo</Titulo>
          <div className="flex flex-wrap gap-2">
            {[["academia", "🥋 Academia"], ["projeto_social", "🤝 Projeto social"]].map(([k, v]) => (
              <button key={k} className="chip py-2" style={(a.tipo || "academia") === k ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}
                onClick={() => { setMudou(true); setA((x: any) => ({ ...x, tipo: k, modulos: k === "projeto_social" ? { ...(x.modulos || {}), mensalidades: false } : x.modulos })); }}>{v}</button>
            ))}
          </div>
          <Ajuda>Projeto social: sem mensalidades e com relatório e lista de presença para prestação de contas.</Ajuda>
          <label className="flex items-center gap-2"><input type="checkbox" checked={!!a.no_diretorio} onChange={(e) => muda("no_diretorio", e.target.checked)} /> Aparecer na página geral de academias</label>

          <Titulo>⭐ Depoimentos na página</Titulo>
          <AprovarDepoimentos />
          <Ajuda>📸 Galeria da página: no Feed, toque em “🌐 pôr na página” nos posts que podem aparecer para todo mundo.</Ajuda>
        </>)}

        {/* ============ VISUAL ============ */}
        {aba === "visual" && (<>
          <h2 className="text-2xl font-bold">Visual</h2>
          <Ajuda>Vale para o app e para a página pública.</Ajuda>

          <Titulo>Cores</Titulo>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="text-sm">Cor da academia<span className="block text-xs text-suave">destaques, abas, faixa</span>
              <input type="color" className="mt-1 h-11 w-full rounded-xl" value={a.cores?.primaria || "#7c3aed"} onChange={(e) => muda("cores", { ...(a.cores || {}), primaria: e.target.value })} /></label>
            <label className="text-sm">Botões<span className="block text-xs text-suave">vazio = cor da academia</span>
              <input type="color" className="mt-1 h-11 w-full rounded-xl" value={cores.botao || a.cores?.primaria || "#7c3aed"} onChange={(e) => mudaCores({ ...cores, botao: e.target.value })} /></label>
            <label className="text-sm">Menu<span className="block text-xs text-suave">lateral e barra de baixo</span>
              <input type="color" className="mt-1 h-11 w-full rounded-xl" value={cores.menu || "#1a2449"} onChange={(e) => mudaCores({ ...cores, menu: e.target.value })} /></label>
            <label className="text-sm">Fundo<span className="block text-xs text-suave">o meio da tela</span>
              <input type="color" className="mt-1 h-11 w-full rounded-xl" value={cores.fundo || "#121a36"} onChange={(e) => mudaCores({ ...cores, fundo: e.target.value })} /></label>
          </div>
          <p className="text-xs text-suave">Paletas prontas (os textos se ajustam sozinhos ao fundo):</p>
          <div className="flex flex-wrap gap-2">
            {PALETAS.map((p) => {
              const f = p.cores.fundo || "#121a36", m = p.cores.menu || "#1a2449";
              const on = (cores.fundo || "") === (p.cores.fundo || "") && (cores.menu || "") === (p.cores.menu || "");
              return (
                <button key={p.id} type="button" onClick={() => mudaCores({ ...p.cores, botao: cores.botao })}
                  className="flex items-center gap-2 rounded-xl border-2 px-2 py-1.5 text-sm" style={{ borderColor: on ? "var(--cor)" : "var(--color-linha)" }}>
                  <span className="flex h-6 w-10 overflow-hidden rounded-md border border-black/20"><span className="w-1/3" style={{ background: m }} /><span className="flex-1" style={{ background: f }} /></span>
                  {p.nome}
                </button>
              );
            })}
            {cores.botao && <button type="button" className="text-sm text-suave underline" onClick={() => mudaCores({ fundo: cores.fundo, menu: cores.menu })}>botões na cor da academia</button>}
          </div>
          {/* Prévia */}
          {(() => {
            const fundo = cores.fundo || "#121a36", menu = cores.menu || "#1a2449", botao = cores.botao || a.cores?.primaria || "#7c3aed";
            return (
              <div className="flex h-36 overflow-hidden rounded-2xl border border-linha text-xs" aria-label="Prévia das cores">
                <div className="w-1/3 space-y-1.5 p-3" style={{ background: menu, color: escura(menu) ? "#eef1fa" : "#151a23" }}>
                  <p className="font-bold">{a.nome}</p>
                  <FaixaTopo academia={a} cor={a.cores?.primaria} altura={4} />
                  <p>🏠 Início</p><p className="font-semibold">✅ Chamada</p><p>👥 Alunos</p>
                </div>
                <div className="flex-1 space-y-2 p-3" style={{ background: fundo, color: escura(fundo) ? "#eef1fa" : "#151a23" }}>
                  <p className="text-base font-bold">Aula de hoje · 19h</p>
                  <p className="opacity-70">Jiu-jitsu adulto · 12 alunos</p>
                  <span className="inline-block rounded-lg px-3 py-1.5 font-semibold" style={{ background: botao, color: textoSobre(botao) }}>Fazer chamada</span>
                </div>
              </div>
            );
          })()}
          {!cores.fundo && (<>
            <p className="text-sm">Sem fundo escolhido, o app usa o modo:</p>
            <div className="flex gap-2">
              {[["escuro", "🌙 Escuro"], ["claro", "☀️ Claro"]].map(([k, v]) => (
                <button key={k} className="chip py-2" style={(a.tema?.modo || "escuro") === k ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}} onClick={() => mudaTema({ modo: k })}>{v}</button>
              ))}
            </div>
          </>)}

          <Titulo>Letra dos títulos</Titulo>
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {FONTES.map(([k, r, ff]) => {
              const on = (a.tema?.fonte || "esportiva") === k;
              return (
                <button key={k} type="button" onClick={() => mudaTema({ fonte: k })} className="rounded-xl border-2 p-3 text-left"
                  style={{ borderColor: on ? "var(--cor)" : "var(--color-linha)" }}>
                  <span className="block text-3xl leading-none" style={{ fontFamily: ff, fontWeight: ["impacto", "tecnologica"].includes(k) ? 400 : 900, textTransform: k === "esportiva" ? "uppercase" : undefined }}>Treino 19h</span>
                  <span className="mt-1 block text-xs text-suave">{on ? "✓ " : ""}{r}</span>
                </button>
              );
            })}
          </div>

          <Titulo>Faixa no topo da página</Titulo>
          <Ajuda>Enfeite da página da academia, do menu e do diretório. Não é a faixa de nenhum aluno.</Ajuda>
          <div className="flex flex-wrap gap-3">
            {ESTILOS_FAIXA_TOPO.map((x) => (
              <button key={x.id} type="button" onClick={() => mudaTema({ faixa_topo: x.id })}
                className="w-36 space-y-2 rounded-xl border-2 p-2 text-left text-sm"
                style={{ borderColor: estiloFaixaTopo(a) === x.id ? "var(--cor)" : "var(--color-linha)" }}>
                <div className="flex h-4 items-center">{x.id === "nenhuma" ? <span className="text-xs text-suave">—</span> : <FaixaTopo estilo={x.id} cor={a.cores?.primaria} altura={12} />}</div>
                <span>{x.nome}</span>
              </button>
            ))}
          </div>

          <Titulo>Graus na faixa do aluno</Titulo>
          <div className="grid gap-2 sm:grid-cols-3">
            {([["barra", "Ponteira preta", "Graus brancos na ponta preta (jiu-jitsu)"], ["branco", "Graus brancos", "Listras brancas na faixa, sem ponteira (judô)"], ["colorido", "Cor da próxima faixa", "Listras na cor da próxima faixa (judô)"]] as const).map(([k, t, d]) => (
              <button key={k} onClick={() => muda("estilo_grau", k)} className="space-y-2 rounded-xl border-2 p-3 text-left"
                style={{ borderColor: (a.estilo_grau || "barra") === k ? "var(--cor)" : "var(--color-linha)" }}>
                <span className="block font-semibold">{(a.estilo_grau || "barra") === k ? "✓ " : ""}{t}</span>
                <Faixa cor="#1d4ed8" graus={2} altura={12} estilo={k} />
                <span className="block text-xs text-suave">{d}</span>
              </button>
            ))}
          </div>

          <Titulo>Efeitos de tela</Titulo>
          <div className="flex flex-wrap gap-2">
            {EFEITOS.map((x) => (
              <button key={x.id} className="chip" onClick={() => mudaTema({ efeito: x.id })}
                style={(a.tema?.efeito || "nenhum") === x.id ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>{x.nome}</button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!a.tema?.efeito_temporada} onChange={(e) => mudaTema({ efeito_temporada: e.target.checked })} /> Trocar sozinho nas datas especiais (Natal, Ano-novo, Carnaval, Junina, Dia das Crianças)</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!a.tema?.abertura} onChange={(e) => mudaTema({ abertura: e.target.checked })} /> Abertura com a logo girando ao abrir o app</label>
          <Ajuda>Os efeitos são leves e não atrapalham o toque. Cada pessoa pode desligar no menu (✨ Desligar efeitos).</Ajuda>

          <Titulo>Banners da página pública</Titulo>
          <Ajuda>Aparecem no topo da página quando a função “Propagandas” está ligada (aba Menu e funções). Ficam salvos na hora.</Ajuda>
          <div className="grid gap-2 sm:grid-cols-3">
            {banners.map((b) => (
              <div key={b.id} className={`overflow-hidden rounded-xl bg-painel2 ${b.ativa ? "" : "opacity-50"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={b.imagem_url} alt="" className="aspect-[12/5] w-full object-cover" />
                <div className="flex items-center justify-between gap-2 p-2 text-xs">
                  <span className="truncate">{b.titulo || "Sem título"}</span>
                  <span className="flex gap-2"><button className="underline" onClick={() => alternarBanner(b)}>{b.ativa ? "ocultar" : "mostrar"}</button><button className="underline" onClick={() => apagarBanner(b)}>apagar</button></span>
                </div>
              </div>
            ))}
          </div>
          {novoBanner ? (
            <div className="grid gap-2 rounded-xl border border-linha p-3 sm:grid-cols-2">
              <input type="file" accept="image/*" className="campo sm:col-span-2" onChange={(e) => setNovoBanner({ ...novoBanner, arquivo: e.target.files?.[0] })} />
              <ColarImagem onImagem={(arq) => setNovoBanner({ ...novoBanner, arquivo: arq })} />
              <input className="campo" placeholder="Título (ex.: Matrículas abertas)" onChange={(e) => setNovoBanner({ ...novoBanner, titulo: e.target.value })} />
              <input className="campo" placeholder="Texto curto" onChange={(e) => setNovoBanner({ ...novoBanner, texto: e.target.value })} />
              <input className="campo sm:col-span-2" placeholder="Link ao tocar (opcional)" onChange={(e) => setNovoBanner({ ...novoBanner, link: e.target.value })} />
              <div className="flex gap-2"><button className="btn" onClick={salvarBanner}>Adicionar</button><button className="btn-sec" onClick={() => setNovoBanner(null)}>Cancelar</button></div>
            </div>
          ) : <button className="btn-sec w-fit" onClick={() => setNovoBanner({})}>+ Banner</button>}
          <Ajuda>Tamanho ideal: 1200 × 500 pixels.</Ajuda>
        </>)}

        {/* ============ MENSALIDADES E COBRANÇA ============ */}
        {aba === "cobranca" && (<>
          <h2 className="text-2xl font-bold">Mensalidades e cobrança</h2>
          <Titulo>Pix da academia</Titulo>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="rotulo">Chave Pix</label><input className="campo" placeholder="CPF, CNPJ, e-mail ou +5524999999999" value={a.pix_chave || ""} onChange={(e) => muda("pix_chave", e.target.value)} /></div>
            <div><label className="rotulo">Nome do recebedor</label><input className="campo" maxLength={25} value={a.pix_nome || ""} onChange={(e) => muda("pix_nome", e.target.value)} /></div>
            <div><label className="rotulo">Cidade</label><input className="campo" maxLength={15} value={a.pix_cidade || ""} onChange={(e) => muda("pix_cidade", e.target.value)} /></div>
          </div>
          <Ajuda>Com a chave preenchida, o aluno vê o QR e o copia e cola já com o valor, e avisa pelo app quando pagar. Pix diferente por modalidade: Mensalidades → Pix e planos.</Ajuda>
          {liberado(a, "mensalidades") && <ConfigPixAuto academiaId={a.id} />}

          {liberado(a, "mensalidades") ? (<>
            <Titulo>Atraso e lembretes</Titulo>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><label className="rotulo">Multa por atraso (%)</label><input type="number" step="0.1" className="campo" value={a.multa_pct ?? 0} onChange={(e) => muda("multa_pct", e.target.value)} /></div>
              <div><label className="rotulo">Juros ao mês (%)</label><input type="number" step="0.1" className="campo" value={a.juros_mes_pct ?? 0} onChange={(e) => muda("juros_mes_pct", e.target.value)} /></div>
              <div><label className="rotulo">Lembrar antes do vencimento (dias)</label><input type="number" className="campo" value={a.aviso_vencimento_dias} onChange={(e) => muda("aviso_vencimento_dias", e.target.value)} /></div>
              <div><label className="rotulo">Cobrar depois do vencimento (dias)</label><input type="number" className="campo" value={a.cobrar_apos_dias} onChange={(e) => muda("cobrar_apos_dias", e.target.value)} /></div>
              <div><label className="rotulo">Virar pendência após (dias)</label><input type="number" className="campo" value={a.pendencia_apos_dias} onChange={(e) => muda("pendencia_apos_dias", e.target.value)} /></div>
              <div><label className="rotulo">Aviso no check-in com (atrasadas)</label><input type="number" className="campo" value={a.alerta_mensalidades_atrasadas} onChange={(e) => muda("alerta_mensalidades_atrasadas", e.target.value)} /></div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!a.juros_dias_uteis} onChange={(e) => muda("juros_dias_uteis", e.target.checked)} /> Contar só dias úteis no atraso (seg a sex)</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!a.gerar_mensalidades_auto} onChange={(e) => muda("gerar_mensalidades_auto", e.target.checked)} /> Gerar as mensalidades do mês sozinho (dia 1º)</label>
            <Ajuda>Juros pro rata: {a.juros_mes_pct || 0}% ao mês ÷ 30 por dia de atraso{a.juros_dias_uteis ? " (só dias úteis)" : ""}. A multa entra uma vez, no primeiro dia de atraso. Coloque 0 para não cobrar.</Ajuda>

            <Titulo>Professores e as mensalidades</Titulo>
            <div className="space-y-1 rounded-xl bg-painel2 p-3 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={!!a.professor_ve_mensalidades}
                onChange={(e) => { setMudou(true); setA((x: any) => ({ ...x, professor_ve_mensalidades: e.target.checked, professor_mexe_mensalidades: e.target.checked ? x.professor_mexe_mensalidades : false })); }} /> Podem <b>ver</b> as dos alunos deles</label>
              <label className={`flex items-center gap-2 ${a.professor_ve_mensalidades ? "" : "opacity-50"}`}><input type="checkbox" disabled={!a.professor_ve_mensalidades} checked={!!a.professor_mexe_mensalidades}
                onChange={(e) => muda("professor_mexe_mensalidades", e.target.checked)} /> Podem <b>mexer</b> (dar baixa, isentar, desfazer)</label>
              <label className="mt-2 flex items-start gap-2 border-t border-linha pt-2"><input type="checkbox" className="mt-1" checked={!!a.mensalidade_por_professor}
                onChange={(e) => muda("mensalidade_por_professor", e.target.checked)} />
                <span>Cada professor <b>recebe</b> as mensalidades das turmas dele (com o Pix dele) e repassa uma parte para a academia</span></label>
              {a.mensalidade_por_professor && (
                <label className="flex flex-wrap items-center gap-2 pl-6">Repasse para a academia:
                  <input className="campo w-20 py-1" type="number" min={0} max={100} step="0.5" value={a.repasse_pct ?? 0} onChange={(e) => muda("repasse_pct", e.target.value)} />% do que o professor receber, até o dia
                  <input className="campo w-16 py-1" type="number" min={1} max={28} value={a.repasse_dia ?? 10} onChange={(e) => muda("repasse_dia", e.target.value)} />do mês seguinte
                </label>
              )}
              <p className="text-xs text-suave">Quem cobra cada modalidade e o Pix de cada uma: Mensalidades → Pix e planos. Os repasses do ano: Mensalidades → Repasses.</p>
            </div>
          </>) : <p className="rounded-xl bg-painel2 p-3 text-sm">As mensalidades com cobrança automática fazem parte do plano {planoMinimoNome("mensalidades")}.</p>}
        </>)}

        {/* ============ CHAMADA E AVISOS ============ */}
        {aba === "regras" && (<>
          <h2 className="text-2xl font-bold">Chamada e avisos</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="rotulo">Raio do check-in (metros)</label><input type="number" className="campo" value={a.checkin_raio_m} onChange={(e) => muda("checkin_raio_m", e.target.value)} /></div>
            <div><label className="rotulo">Tolerância de atraso (min)</label><input type="number" className="campo" value={a.tolerancia_atraso_min} onChange={(e) => muda("tolerancia_atraso_min", e.target.value)} /></div>
            <div><label className="rotulo">Meta de treinos por semana</label><input type="number" min={1} max={7} className="campo" value={a.meta_semanal_padrao ?? 2} onChange={(e) => muda("meta_semanal_padrao", e.target.value)} /></div>
            <div><label className="rotulo">Alerta de aluno sumido (dias)</label><input type="number" className="campo" value={a.alerta_dias_sem_vir} onChange={(e) => muda("alerta_dias_sem_vir", e.target.value)} /></div>
            <div><label className="rotulo">Aviso de aniversário (dias antes)</label><input type="number" className="campo" value={a.aviso_aniversario_dias} onChange={(e) => muda("aviso_aniversario_dias", e.target.value)} /></div>
            <div><label className="rotulo">“Sentimos sua falta” após (dias)</label><input type="number" className="campo" value={a.reengajar_dias} onChange={(e) => muda("reengajar_dias", e.target.value)} /></div>
          </div>
          {liberado(a, "peso") && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!a.lembrete_peso_semanal} onChange={(e) => muda("lembrete_peso_semanal", e.target.checked)} /> Toda segunda, lembrar quem vai competir de registrar o peso</label>}

          {a.checkin_gps !== undefined && (
            <div className="space-y-2 rounded-2xl bg-painel2 p-3">
              <p className="font-semibold">📍 Check-in pelo GPS do celular</p>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={a.checkin_gps !== false} onChange={(e) => muda("checkin_gps", e.target.checked)} /> O aluno pode fazer check-in pelo GPS quando chega perto da academia (sem QR)</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={a.checkin_gps === false} checked={!!a.checkin_gps_auto} onChange={(e) => muda("checkin_gps_auto", e.target.checked)} /> Já marcar presente direto (sem o professor aceitar)</label>
              <p className="text-xs text-suave">Usa a localização da aba Perfil e o raio acima.</p>
            </div>
          )}

          {liberado(a, "chamada_facial") && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={(a.modos_chamada || []).includes("facial")}
                onChange={(e) => muda("modos_chamada", e.target.checked ? Array.from(new Set([...(a.modos_chamada || ["manual"]), "facial"])) : (a.modos_chamada || []).filter((x: string) => x !== "facial"))} />
              <span>Chamada por reconhecimento facial (foto da turma). Cada aluno cadastra o rosto na própria ficha, com autorização. Só um código numérico fica guardado.</span>
            </label>
          )}

          {a.modulos?.tecnicas === true && (<>
            <Titulo>Técnicas e estudo</Titulo>
            <div className="flex items-center gap-2 text-sm">
              <span>Meta de estudo por semana (quizzes/roletas):</span>
              <input type="number" min={1} max={20} className="campo w-20" value={a.meta_estudo_semanal ?? 3} onChange={(e) => muda("meta_estudo_semanal", e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!a.tecnicas_progressivas} onChange={(e) => muda("tecnicas_progressivas", e.target.checked)} /> Técnicas progressivas: o aluno vê a matéria até a próxima faixa dele</label>
          </>)}
          <Ajuda>Fotos do feed ficam {a.feed_retencao_dias || 30} dias e depois são apagadas para liberar espaço.</Ajuda>
        </>)}

        {/* ============ MENU E FUNÇÕES ============ */}
        {aba === "menu" && (<>
          <h2 className="text-2xl font-bold">Menu e funções</h2>
          <Titulo>Menu</Titulo>
          <EditorMenu academia={a} onChange={(m) => muda("menu", m)} />

          <Titulo>Funções ligadas</Titulo>
          <Ajuda>Ligue só o que a academia usa. O que está desligado some do app para todo mundo.</Ajuda>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {MODULOS.map(([k, v]) => {
              if (!liberado(a, k)) return null;
              if (k === "programa" && a.modulos?.tecnicas !== true) return null; // usa as técnicas cadastradas
              const on = a.modulos?.[k] !== false;
              return (
                <li key={k}>
                  <button type="button" role="switch" aria-checked={on} onClick={() => muda("modulos", { ...(a.modulos || {}), [k]: !on })}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl bg-painel2 px-3 py-2.5 text-left text-sm ${on ? "" : "opacity-70"}`}>
                    <span>{v}</span>
                    <span className="relative inline-block h-6 w-11 shrink-0 rounded-full transition" style={{ background: on ? "var(--color-ok)" : "var(--color-linha)" }}>
                      <span className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all" style={{ left: on ? "1.35rem" : "0.15rem" }} />
                    </span>
                  </button>
                </li>
              );
            })}
            {ctx.master && (
              <li>
                <button type="button" role="switch" aria-checked={!!a.modulos?.tecnicas} onClick={() => muda("modulos", { ...(a.modulos || {}), tecnicas: !a.modulos?.tecnicas })}
                  className="flex w-full items-center justify-between gap-3 rounded-xl bg-painel2 px-3 py-2.5 text-left text-sm">
                  <span>Técnicas e estudo <span className="text-suave">(só master)</span></span>
                  <span className="relative inline-block h-6 w-11 shrink-0 rounded-full transition" style={{ background: a.modulos?.tecnicas ? "var(--color-ok)" : "var(--color-linha)" }}>
                    <span className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all" style={{ left: a.modulos?.tecnicas ? "1.35rem" : "0.15rem" }} />
                  </span>
                </button>
              </li>
            )}
          </ul>
          <Link href={`/${ctx.academia.slug}/app/lembretes`} className="flex items-center gap-3 rounded-2xl bg-painel2 p-3">
            <span className="text-2xl" aria-hidden>⏰</span>
            <span className="min-w-0 flex-1"><b className="block">Lembretes automáticos</b><span className="text-sm text-suave">“Vai hoje?” 1 h antes da aula, mensalidade com Pix, sumidos, resumo do mês… ligue e desligue cada um.</span></span>
            <span aria-hidden>→</span>
          </Link>
        </>)}

        {/* ============ CONTRATO E BACKUP ============ */}
        {aba === "docs" && (<>
          <h2 className="text-2xl font-bold">Contrato e backup</h2>
          <p className="rounded-xl bg-painel2 p-3 text-sm">Plano atual: <b>{rotuloPlano(a.plano)}</b>. Para mudar de plano, fale com o suporte do MA Academias.</p>
          {liberado(a, "contrato") && (<>
            <Titulo>Contrato e termos</Titulo>
            <Ajuda>Os alunos (ou responsáveis) aceitam no app. Se você mudar o texto, todos aceitam de novo. {aceites !== null && `Versão atual: ${aceites} aceite(s).`}</Ajuda>
            <textarea className="campo min-h-40 text-sm" placeholder={"Ex.: 1. A mensalidade vence todo dia 10...\n2. O aluno declara estar apto à prática de atividade física...\n3. Autorizo o uso de imagem..."} value={a.contrato_texto || ""} onChange={(e) => muda("contrato_texto", e.target.value)} />
          </>)}
          {liberado(a, "indicacoes") && (<>
            <Titulo>Indique um amigo</Titulo>
            <input className="campo" placeholder="Recompensa (ex.: 10% de desconto na próxima mensalidade, kimono, selo…)" value={a.recompensa_indicacao || ""} onChange={(e) => muda("recompensa_indicacao", e.target.value)} />
            <Ajuda>O aluno compartilha o link dele. Quando o amigo se cadastra e você aprova, a indicação aparece em Alunos e ele ganha o título 🤝 Embaixador.</Ajuda>
          </>)}
          {liberado(a, "backup") && (<>
            <Titulo>Backup</Titulo>
            <Backup academia={a} />
          </>)}
          <Titulo>🔐 Quem abriu dados sensíveis</Titulo>
          <AcessosSensiveis academiaId={a.id} />
          <Ajuda>📱 Os QR Codes (check-in da parede, cadastro e página) ficam em Chamada → QR Codes.</Ajuda>
        </>)}
      </section>

      {/* Salvar sempre à vista */}
      <div className="nao-imprimir fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 px-4 md:sticky md:bottom-4 md:px-0">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 rounded-2xl border border-linha bg-painel p-3 shadow-xl">
          <span className="text-sm text-suave">{msg || (mudou ? "Você tem alterações sem salvar." : "Tudo salvo.")}</span>
          <button className="btn" onClick={salvar}>Salvar alterações</button>
        </div>
      </div>
    </div>
  );
}
