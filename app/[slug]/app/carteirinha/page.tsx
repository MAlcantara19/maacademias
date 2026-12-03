"use client";
import { ColarImagem } from "@/components/ColarImagem";
import { SeletorFoto } from "@/components/RecortarFoto";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { abrirAnexo, dataBR, hojeISO } from "@/lib/util";
import { CAMPOS_CARTAO, CartaoAluno, CartaoNaTela, MODELOS_CARTAO, VersoCartao, modeloDoCartao, temaDoCartao, type ConfigCartao } from "@/components/CartaoAluno";
import { liberado } from "@/lib/planos";
import { QR } from "@/components/QR";
import { useMsg } from "@/lib/toast";
import { Esqueleto } from "@/components/Esqueleto";

// Chavinha liga/desliga
function Chave({ on, rotulo, onClick, bloqueada }: { on: boolean; rotulo: string; onClick: () => void; bloqueada?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} disabled={bloqueada}
      className="flex items-center justify-between gap-3 rounded-xl bg-painel2 px-3 py-2 text-left text-sm disabled:opacity-50">
      <span>{rotulo}{bloqueada ? " 🔒" : ""}</span>
      <span className="relative inline-block h-5 w-9 shrink-0 rounded-full transition" style={{ background: on ? "var(--color-ok)" : "var(--color-linha, #64748b55)" }}>
        <span className="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all" style={{ left: on ? "1.1rem" : "0.15rem" }} />
      </span>
    </button>
  );
}

function Carteirinha() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const params = useSearchParams();
  const cartao = useRef<HTMLDivElement>(null);
  const verso = useRef<HTMLDivElement>(null);
  const fundoTela = useRef<HTMLDivElement>(null);
  const [gerandoFundo, setGerandoFundo] = useState(false);
  const [cfg, setCfg] = useState<ConfigCartao>(ctx.academia.carteirinha || {});
  const [editando, setEditando] = useState(false);
  const plano = ctx.academia; // plano + chavinhas do master
  const podeModelos = liberado(plano, "carteirinha_modelos");
  const podeCompleta = liberado(plano, "carteirinha_completa");
  // o que o plano não tem não vale, mesmo que esteja salvo
  const cfgValida: ConfigCartao = {
    ...cfg,
    modelo: podeModelos ? modeloDoCartao(cfg) : "cartao",
    tema: podeModelos ? temaDoCartao(cfg) : "escuro",
    cor: podeModelos ? cfg.cor : undefined,
    nascimento: podeModelos ? cfg.nascimento : true, desde: podeModelos ? cfg.desde : true, modalidade: podeModelos ? cfg.modalidade : true, qr: podeModelos ? cfg.qr : true,
    nome_completo: podeModelos ? cfg.nome_completo : true, faixa: podeModelos ? cfg.faixa : true,
    fundo_foto: cfg.fundo_foto, verso: podeCompleta && cfg.verso,
  };
  async function salvarModelo() {
    const novo = { ...cfg, modelo: modeloDoCartao(cfg), tema: temaDoCartao(cfg) }; // modelos antigos viram "Cartão"
    const { error } = await sb.from("academias").update({ carteirinha: novo }).eq("id", ctx.academia.id);
    if (!error) setCfg(novo);
    setMsg(error ? error.message : "Modelo da carteirinha salvo para todos os alunos.");
    if (!error) setEditando(false);
  }
  const [opcoes, setOpcoes] = useState<any[]>(ctx.meusAlunos);
  const [alunoId, setAlunoId] = useState(params.get("aluno") || ctx.meusAlunos[0]?.id || "");
  const [p, setP] = useState<any>(null);
  const [cartoes, setCartoes] = useState<any[]>([]);
  const [fed, setFed] = useState<any>(null);
  const [msg, setMsg] = useMsg();
  const ano = Number(hojeISO().slice(0, 4));
  const cor = ctx.academia.cores?.primaria || "#7c3aed";

  useEffect(() => {
    if (ctx.equipe) sb.from("painel_alunos").select("membro_id, nome").eq("academia_id", ctx.academia.id).eq("ativo", true).order("nome")
      .then(({ data }) => { setOpcoes((data || []).map((d: any) => ({ id: d.membro_id, nome: d.nome }))); if (!alunoId && data?.[0]) setAlunoId(data[0].membro_id); });
  }, []); // eslint-disable-line

  const [carregando, setCarregando] = useState(true);
  async function carregar() {
    if (!alunoId) return setCarregando(false);
    const { data } = await sb.from("painel_alunos").select("*").eq("membro_id", alunoId).maybeSingle();
    setCarregando(false);
    const { data: perfil } = data ? await sb.from("perfis").select("foto_carteirinha_url").eq("id", data.perfil_id).maybeSingle() : { data: null };
    setP(data ? { ...data, foto: perfil?.foto_carteirinha_url || data.foto_url } : null);
    const { data: c } = await sb.from("carteirinhas").select("*").eq("membro_id", alunoId).order("ano", { ascending: false });
    setCartoes(c || []);
  }
  useEffect(() => { carregar(); }, [alunoId]); // eslint-disable-line

  const ativa = cartoes.find((c) => c.tipo === "academia" && c.ativa);

  async function gerarImagem(el = cartao.current) {
    if (!el) return null;
    return (await import("html-to-image")).toPng(el, { pixelRatio: 3, cacheBust: true });
  }
  // Papel de parede da tela de bloqueio: carteirinha + QR grande, no tamanho do celular
  async function papelDeParede() {
    setGerandoFundo(true);
    await new Promise((r) => setTimeout(r, 300));
    const url = fundoTela.current ? await (await import("html-to-image")).toPng(fundoTela.current, { pixelRatio: 3, cacheBust: true }) : null;
    setGerandoFundo(false);
    if (!url) return;
    const a = document.createElement("a");
    a.href = url; a.download = `tela-de-bloqueio-${(p?.apelido || p?.nome || "aluno").split(" ")[0].toLowerCase()}.png`; a.click();
    setMsg("Imagem baixada! No celular: Galeria → abra a imagem → ⋮ → Definir como papel de parede → Tela de bloqueio.");
  }

  async function baixar() {
    const nome = (p?.nome || "aluno").replace(/\s+/g, "-").toLowerCase();
    for (const [el, lado] of [[cartao.current, "frente"], [cfgValida.verso ? verso.current : null, "verso"]] as const) {
      const url = await gerarImagem(el);
      if (!url) continue;
      const a = document.createElement("a");
      a.href = url; a.download = `carteirinha-${nome}-${ano}${cfgValida.verso ? `-${lado}` : ""}.png`; a.click();
    }
  }
  async function salvarHistorico() {
    const url = await gerarImagem();
    if (!url) return;
    const blob = await (await fetch(url)).blob();
    const caminho = `${ctx.academia.id}/carteirinhas/${alunoId}-${ano}-${Date.now()}.png`;
    const up = await sb.storage.from("privado").upload(caminho, blob, { contentType: "image/png" });
    if (up.error) return setMsg("Não foi possível salvar a imagem: " + up.error.message);
    const { error } = await sb.from("carteirinhas").insert({
      academia_id: ctx.academia.id, membro_id: alunoId, tipo: "academia", ano, foto_url: p?.foto || null,
      imagem_url: "privado:" + caminho, valida_ate: `${ano}-12-31`,
    });
    setMsg(error ? error.message : `Carteirinha ${ano} salva no histórico.`);
    carregar();
  }
  async function trocarFoto(arquivo?: File) {
    if (!arquivo || !p) return;
    const caminho = `${ctx.academia.id}/fotos/carteirinha-${p.perfil_id}-${Date.now()}.${arquivo.name.split(".").pop()}`;
    const up = await sb.storage.from("publico").upload(caminho, arquivo);
    if (up.error) return setMsg(up.error.message);
    await sb.from("perfis").update({ foto_carteirinha_url: sb.storage.from("publico").getPublicUrl(caminho).data.publicUrl }).eq("id", p.perfil_id);
    carregar();
  }
  // ---------- Carteirinhas em lote (PDF no tamanho de cartão, para imprimir ou mandar para a gráfica) ----------
  const [turmasLote, setTurmasLote] = useState<any[]>([]);
  const [lote, setLote] = useState<{ turma: string; verso: boolean } | null>(null);
  const [loteAtual, setLoteAtual] = useState<any>(null);
  const [loteMsg, setLoteMsg] = useState("");
  const cartaoLote = useRef<HTMLDivElement>(null);
  const versoLote = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ctx.equipe) sb.from("turmas").select("id, nome").eq("academia_id", ctx.academia.id).eq("ativa", true).order("nome").then(({ data }) => setTurmasLote(data || []));
  }, []); // eslint-disable-line
  const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function imagensProntas(el: HTMLElement | null) {
    if (!el) return;
    await Promise.all(Array.from(el.querySelectorAll("img")).map((i) => (i.complete ? Promise.resolve() : i.decode().catch(() => {}))));
  }
  async function gerarLote() {
    if (!lote) return;
    setLoteMsg("Buscando os alunos…");
    let ids: string[] = [];
    if (lote.turma) {
      const { data } = await sb.from("matriculas").select("membro_id").eq("turma_id", lote.turma).eq("status", "ativa");
      ids = (data || []).map((m: any) => m.membro_id);
    }
    let q = sb.from("painel_alunos").select("*").eq("academia_id", ctx.academia.id).eq("ativo", true).order("nome");
    if (lote.turma) q = q.in("membro_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    const { data: alunos } = await q;
    if (!alunos?.length) return setLoteMsg("Nenhum aluno nessa turma.");
    const [{ data: fotos }, { data: cods }] = await Promise.all([
      sb.from("perfis").select("id, foto_carteirinha_url").in("id", alunos.map((a: any) => a.perfil_id)),
      sb.from("carteirinhas").select("membro_id, codigo").eq("tipo", "academia").eq("ativa", true).in("membro_id", alunos.map((a: any) => a.membro_id)),
    ]);
    const fotoDe = new Map((fotos || []).map((f: any) => [f.id, f.foto_carteirinha_url]));
    const codDe = new Map((cods || []).map((c: any) => [c.membro_id, c.codigo]));
    const frentes: string[] = [];
    let versoImg: string | null = null;
    for (const [i, a] of alunos.entries()) {
      setLoteMsg(`Montando ${i + 1} de ${alunos.length}…`);
      setLoteAtual({ ...a, foto: fotoDe.get(a.perfil_id) || a.foto_url, codigo: codDe.get(a.membro_id) || a.membro_id });
      await espera(120); await imagensProntas(cartaoLote.current); await espera(80);
      if (cartaoLote.current) frentes.push(await (await import("html-to-image")).toPng(cartaoLote.current, { pixelRatio: 3, cacheBust: true }));
      if (lote.verso && !versoImg && versoLote.current) versoImg = await (await import("html-to-image")).toPng(versoLote.current, { pixelRatio: 3, cacheBust: true });
    }
    setLoteAtual(null);
    setLoteMsg("Gerando o PDF…");
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const cracha = cfgValida.modelo === "cracha";
    const W = cracha ? 54 : 85.6, H = cracha ? 85.6 : 54, gap = 3;
    const cols = cracha ? 3 : 2, rows = cracha ? 3 : 5, porPag = cols * rows;
    const mx = (210 - (cols * W + (cols - 1) * gap)) / 2, my = (297 - (rows * H + (rows - 1) * gap)) / 2;
    const pagina = (imgs: string[], espelhar: boolean) => imgs.forEach((img, k) => {
      const c = k % cols, r = Math.floor(k / cols);
      const x = mx + (espelhar ? cols - 1 - c : c) * (W + gap), y = my + r * (H + gap);
      doc.addImage(img, "PNG", x, y, W, H);
      doc.setDrawColor(190); doc.setLineWidth(0.1); doc.rect(x, y, W, H); // linha de corte
    });
    for (let i = 0; i < frentes.length; i += porPag) {
      if (i) doc.addPage();
      const grupo = frentes.slice(i, i + porPag);
      pagina(grupo, false);
      if (versoImg) { doc.addPage(); pagina(grupo.map(() => versoImg!), true); }
    }
    const turmaNome = turmasLote.find((t) => t.id === lote.turma)?.nome || "todos";
    doc.save(`carteirinhas-${turmaNome.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-")}-${ano}.pdf`);
    setLoteMsg(`✅ PDF com ${frentes.length} carteirinha(s) (${cracha ? "54 × 85,6" : "85,6 × 54"} mm, tamanho de cartão). Imprima em 100% (sem "ajustar à página").`);
  }

  // ---------- Carteirinha digital: QR que vale só hoje ----------
  const [qrHoje, setQrHoje] = useState<string | null>(null);
  const [agora, setAgora] = useState(new Date());
  const [digital, setDigital] = useState(false);
  const [soDiario, setSoDiario] = useState(!!ctx.academia.carteirinha_qr_diario);
  useEffect(() => {
    if (!digital || !alunoId) return;
    sb.rpc("qr_do_dia", { p_membro: alunoId }).then(({ data }) => setQrHoje(data || null));
    const t = setInterval(() => setAgora(new Date()), 1000);
    return () => clearInterval(t);
  }, [digital, alunoId]); // eslint-disable-line

  async function enviarFederacao() {
    if (!fed?.entidade) return setMsg("Informe a federação.");
    let imagem: string | null = null;
    if (fed.arquivo) {
      const caminho = `${ctx.academia.id}/carteirinhas/federacao-${alunoId}-${Date.now()}.${fed.arquivo.name.split(".").pop()}`;
      const up = await sb.storage.from("privado").upload(caminho, fed.arquivo);
      if (up.error) return setMsg(up.error.message);
      imagem = "privado:" + caminho;
    }
    const { error } = await sb.from("carteirinhas").insert({
      academia_id: ctx.academia.id, membro_id: alunoId, tipo: "federacao", entidade: fed.entidade, numero: fed.numero || null,
      ano, valida_ate: fed.valida_ate || null, imagem_url: imagem,
    });
    setMsg(error ? error.message : "Carteirinha da federação enviada.");
    setFed(null); carregar();
  }

  return (
    <div className="space-y-5">
      <h1 className="text-4xl font-extrabold">Carteirinha</h1>
      {opcoes.length > 1 && (
        <select className="campo max-w-sm" value={alunoId} onChange={(e) => setAlunoId(e.target.value)} aria-label="Aluno">
          {opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
        </select>
      )}

      {!p && carregando && <Esqueleto tipo="cartoes" />}
      {p && (
        <>
          {/* Papel de parede (fica fora da tela; só aparece na imagem gerada) */}
          {gerandoFundo && (
            <div style={{ position: "fixed", left: -10000, top: 0 }}>
              <div ref={fundoTela} className="flex flex-col items-center justify-between p-6 text-white"
                style={{ width: 360, height: 780, background: `linear-gradient(180deg, #0b0f1d 0%, ${ctx.academia.cores?.primaria || "#7c3aed"} 160%)`, fontFamily: "Barlow, sans-serif" }}>
                <div className="h-40" />
                <div className="flex flex-col items-center gap-4">
                  <div style={{ transform: "scale(.82)" }}><CartaoAluno academia={ctx.academia} p={p} cfg={{ ...cfgValida, qr: false }} ano={ano} codigo={ativa?.codigo || p.membro_id} /></div>
                  <div className="rounded-2xl bg-white p-3"><QR texto={ativa?.codigo || p.membro_id} tamanho={170} /></div>
                  <p className="text-sm opacity-80">Mostre este QR na recepção</p>
                </div>
                <p className="text-xs opacity-60">{ctx.academia.nome} · {ano}</p>
              </div>
            </div>
          )}

          {/* O cartão (na tela: brilho holográfico e toque para virar; a imagem baixada sai sem o brilho) */}
          <div className="flex justify-center overflow-x-auto py-2 sm:justify-start">
            <CartaoNaTela
              frente={<CartaoAluno ref={cartao} academia={ctx.academia} p={p} cfg={cfgValida} ano={ano} codigo={ativa?.codigo || p.membro_id} />}
              verso={cfgValida.verso ? <VersoCartao ref={verso} academia={ctx.academia} cfg={cfgValida} ano={ano} /> : undefined} />
          </div>

          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={baixar}>⬇️ Baixar imagem</button>
            <button className="btn-sec" onClick={papelDeParede} disabled={gerandoFundo}>{gerandoFundo ? "Gerando…" : "📱 Papel de parede (tela de bloqueio)"}</button>
            {ctx.equipe && <button className="btn-sec" onClick={salvarHistorico}>Salvar {ano} no histórico</button>}
            {ctx.admin && <button className="btn-sec" onClick={() => setEditando(!editando)}>🎨 Personalizar modelo</button>}
            <SeletorFoto rotulo="📷 Trocar foto da carteirinha" className="btn-sec" formato={0.75} onPronto={(arq) => trocarFoto(arq)} />
          </div>
          {msg && <p className="text-sm text-suave">{msg}</p>}

          {editando && ctx.admin && (
            <section className="space-y-4 rounded-2xl border border-linha bg-painel p-4">
              <h2 className="text-2xl font-bold">Modelo da carteirinha</h2>
              <p className="text-sm text-suave">Vale para todos os alunos. A prévia acima muda na hora.</p>

              <div className="grid grid-cols-2 gap-2 sm:max-w-md">
                {MODELOS_CARTAO.map((m) => {
                  const ativo = modeloDoCartao(cfg) === m.id;
                  return (
                    <button key={m.id} type="button" disabled={!podeModelos && m.id !== "cartao"} onClick={() => setCfg({ ...cfg, modelo: m.id })}
                      className="flex flex-col items-center gap-2 rounded-xl border-2 p-3 text-center disabled:opacity-50"
                      style={{ borderColor: ativo ? "var(--cor)" : "var(--color-linha)" }}>
                      {/* desenhinho do formato */}
                      {m.id === "cartao" ? (
                        <span className="flex h-14 w-[88px] gap-1.5 rounded-md bg-painel2 p-1.5" aria-hidden>
                          <span className="h-full w-6 rounded-sm" style={{ background: "var(--cor)", opacity: 0.7 }} />
                          <span className="flex flex-1 flex-col gap-1"><span className="h-1.5 w-full rounded-sm bg-linha" /><span className="h-1.5 w-2/3 rounded-sm bg-linha" /><span className="mt-auto h-1.5 w-1/2 rounded-sm bg-linha" /></span>
                        </span>
                      ) : (
                        <span className="flex h-[88px] w-14 flex-col items-center gap-1 rounded-md bg-painel2 p-1.5" aria-hidden>
                          <span className="h-8 w-7 rounded-sm" style={{ background: "var(--cor)", opacity: 0.7 }} />
                          <span className="h-1.5 w-9 rounded-sm bg-linha" /><span className="h-1 w-6 rounded-sm bg-linha" /><span className="mt-auto h-1.5 w-full rounded-sm bg-linha" />
                        </span>
                      )}
                      <span><span className="block font-semibold">{m.nome}{!podeModelos && m.id !== "cartao" ? " 🔒" : ""}</span><span className="text-xs text-suave">{m.texto}</span></span>
                    </button>
                  );
                })}
              </div>

              <div>
                <p className="mb-2 text-sm font-semibold">O que aparece na frente</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {CAMPOS_CARTAO.map(([k, r]) => (
                    <Chave key={k} rotulo={r} on={(cfg as any)[k] !== false} bloqueada={!podeModelos && k !== "logo"} onClick={() => setCfg({ ...cfg, [k]: (cfg as any)[k] === false })} />
                  ))}
                  <Chave rotulo="Fundo claro (estilo documento)" on={temaDoCartao(cfg) === "claro"} bloqueada={!podeModelos}
                    onClick={() => setCfg({ ...cfg, tema: temaDoCartao(cfg) === "claro" ? "escuro" : "claro" })} />
                  <Chave rotulo="Verso com as informações da academia" on={!!cfg.verso} bloqueada={!podeCompleta} onClick={() => setCfg({ ...cfg, verso: !cfg.verso })} />
                </div>
                {!podeModelos && <p className="mt-2 text-xs text-suave">🔒 Crachá e as chavinhas ficam nos planos com modelos de carteirinha.</p>}
                <p className="mt-2 text-xs text-suave">A data de nascimento não aparece: só o ano. A faixa sai desenhada com os graus do jeito da modalidade (judô na ponta, jiu-jitsu na ponteira).</p>
              </div>
              {podeModelos && <label className="flex items-center gap-2 text-sm">Cor de destaque <input type="color" value={cfg.cor || ctx.academia.cores?.primaria || "#7c3aed"} onChange={(e) => setCfg({ ...cfg, cor: e.target.value })} /></label>}
              <div className="space-y-2 rounded-xl bg-painel2 p-3 text-sm">
                <p className="font-semibold">🖼️ Fundo da carteirinha</p>
                <div className="flex flex-wrap gap-2">
                  {([["logo", "Logo da academia (centro)"], ["capa", "Foto de capa / banner"], ["imagem", "Imagem escolhida"], ["nenhum", "Sem imagem"]] as const).map(([k, r]) => (
                    <button key={k} type="button" className="chip" disabled={(k === "logo" && !ctx.academia.logo_url) || (k === "capa" && !ctx.academia.capa_url)}
                      onClick={() => setCfg({ ...cfg, fundo: k, fundo_foto: false })}
                      style={(cfg.fundo || (cfg.fundo_foto ? "capa" : "logo")) === k ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>{r}</button>
                  ))}
                </div>
                {!ctx.academia.logo_url && <p className="text-xs text-suave">Cadastre a logo em Personalizar academia para usar de fundo.</p>}
                {cfg.fundo === "imagem" && (
                  <SeletorFoto rotulo="📁 Escolher imagem do fundo" formato={85.6 / 54} onPronto={async (arq) => {
                    const caminho = `${ctx.academia.id}/carteirinha-fundo-${Date.now()}.jpg`;
                    const up = await sb.storage.from("publico").upload(caminho, arq);
                    if (up.error) return setMsg(up.error.message);
                    setCfg({ ...cfg, fundo: "imagem", fundo_url: sb.storage.from("publico").getPublicUrl(caminho).data.publicUrl });
                  }} />
                )}
                {(cfg.fundo || "logo") !== "nenhum" && (
                  <label className="flex items-center gap-3">Destaque do fundo <input type="range" min={5} max={40} value={cfg.fundo_forca ?? 12} className="flex-1" onChange={(e) => setCfg({ ...cfg, fundo_forca: Number(e.target.value) })} /></label>
                )}
              </div>
              <input className="campo" maxLength={60} placeholder="Frase no rodapé (opcional), ex.: Disciplina dentro e fora do tatame" value={cfg.frase || ""} onChange={(e) => setCfg({ ...cfg, frase: e.target.value })} />

              {podeCompleta && cfg.verso && (
                <div className="space-y-1 rounded-xl bg-painel2 p-3 text-sm">
                  <p className="font-semibold">Texto do verso</p>
                  <textarea className="campo min-h-20" maxLength={240} placeholder="Regras, recado… (endereço, WhatsApp e Instagram entram sozinhos)" value={cfg.verso_texto || ""} onChange={(e) => setCfg({ ...cfg, verso_texto: e.target.value })} />
                </div>
              )}

              <details className="rounded-xl bg-painel2 p-3 text-sm">
                <summary className="cursor-pointer font-semibold">📐 Tamanhos ideais das imagens</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-suave">
                  <li><b className="text-texto">Logo:</b> quadrada, PNG com fundo transparente, de 512 × 512 a 1000 × 1000 px. Na carteirinha ela ocupa um quadradinho; desenho simples aparece melhor que texto miúdo.</li>
                  <li><b className="text-texto">Foto do aluno:</b> em pé (3 × 4), rosto centralizado, pelo menos 600 × 800 px.</li>
                  <li><b className="text-texto">Foto de capa (fundo):</b> 1600 × 600 px, sem texto (fica escurecida atrás dos dados).</li>
                  <li><b className="text-texto">Carteirinha baixada:</b> sai em alta (cerca de 1280 × 810 px), boa para gráfica em PVC no tamanho de cartão de crédito (85,6 × 54 mm).</li>
                </ul>
              </details>

              <div className="flex gap-2"><button className="btn" onClick={salvarModelo}>Salvar modelo</button><button className="btn-sec" onClick={() => { setCfg(ctx.academia.carteirinha || {}); setEditando(false); }}>Cancelar</button></div>
            </section>
          )}

          <section className="space-y-3 rounded-2xl bg-painel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-2xl font-bold">📱 Carteirinha digital</h2>
              <button className="btn text-sm" onClick={() => setDigital(!digital)}>{digital ? "Fechar" : "Mostrar QR de hoje"}</button>
            </div>
            <p className="text-sm text-suave">O QR muda todo dia: print de ontem não funciona. Mostre na recepção ou na chamada.</p>
            {digital && (
              <div className="flex flex-col items-center gap-3 rounded-2xl p-4 text-white" style={{ background: `linear-gradient(135deg, #0b0f1d, ${cor})` }}>
                <p className="text-lg font-bold">{p.apelido || p.nome}</p>
                <div className="relative rounded-2xl bg-white p-3">
                  {qrHoje ? <QR texto={qrHoje} tamanho={210} /> : <div className="flex h-[210px] w-[210px] items-center justify-center text-sm text-black">Gerando…</div>}
                  <span className="qr-brilho pointer-events-none absolute inset-0 rounded-2xl" aria-hidden />
                </div>
                <p className="numero text-2xl font-bold">{agora.toLocaleTimeString("pt-BR")}</p>
                <p className="text-sm opacity-90">Válido só hoje · {agora.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" })}</p>
              </div>
            )}
            {ctx.admin && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={soDiario} onChange={async (e) => {
                  setSoDiario(e.target.checked);
                  const { error } = await sb.from("academias").update({ carteirinha_qr_diario: e.target.checked }).eq("id", ctx.academia.id);
                  setMsg(error ? error.message : e.target.checked ? "Agora a chamada só aceita o QR do dia (carteirinha digital)." : "A chamada aceita também a carteirinha impressa.");
                }} />
                <span>Na chamada, aceitar <b>só</b> o QR do dia (bloqueia carteirinha impressa e prints).</span>
              </label>
            )}
          </section>

          {ctx.equipe && (
            <section className="space-y-2 rounded-2xl bg-painel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-2xl font-bold">🖨️ Carteirinhas em lote</h2>
                <button className="btn-sec text-sm" onClick={() => setLote(lote ? null : { turma: "", verso: !!cfgValida.verso })}>{lote ? "Fechar" : "Gerar PDF da turma"}</button>
              </div>
              <p className="text-sm text-suave">Várias por folha A4, no tamanho exato do cartão, com linha de corte. Serve para imprimir aqui ou mandar para a gráfica.</p>
              {lote && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <select className="campo sm:w-auto" value={lote.turma} onChange={(e) => setLote({ ...lote, turma: e.target.value })}>
                    <option value="">Todos os alunos ativos</option>
                    {turmasLote.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                  </select>
                  {cfgValida.verso && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={lote.verso} onChange={(e) => setLote({ ...lote, verso: e.target.checked })} /> Incluir verso (frente e verso)</label>}
                  <button className="btn" onClick={gerarLote} disabled={!!loteAtual}>📄 Gerar PDF</button>
                </div>
              )}
              {loteMsg && <p className="text-sm text-suave">{loteMsg}</p>}
              {loteAtual && (
                <div style={{ position: "fixed", left: -10000, top: 0 }} aria-hidden>
                  <CartaoAluno ref={cartaoLote} academia={ctx.academia} p={loteAtual} cfg={cfgValida} ano={ano} codigo={loteAtual.codigo} />
                  {lote?.verso && <VersoCartao ref={versoLote} academia={ctx.academia} cfg={cfgValida} ano={ano} />}
                </div>
              )}
            </section>
          )}

          {/* Federação */}
          <section className="rounded-2xl bg-painel p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-2xl font-bold">Federação</h2>
              <button className="btn-sec text-sm" onClick={() => setFed(fed ? null : { entidade: "" })}>Enviar carteirinha</button>
            </div>
            {fed && (
              <div className="mb-4 grid gap-2 sm:grid-cols-2">
                <input className="campo" placeholder="Federação (ex.: Federação de Judô do RJ)" onChange={(e) => setFed({ ...fed, entidade: e.target.value })} />
                <input className="campo" placeholder="Número de registro" onChange={(e) => setFed({ ...fed, numero: e.target.value })} />
                <div><label className="rotulo">Válida até</label><input type="date" className="campo" onChange={(e) => setFed({ ...fed, valida_ate: e.target.value })} /></div>
                <div><label className="rotulo">Foto da carteirinha</label><input type="file" accept="image/*,application/pdf" className="campo" onChange={(e) => setFed({ ...fed, arquivo: e.target.files?.[0] })} />
                  <ColarImagem onImagem={(arq) => setFed({ ...fed, arquivo: arq })} />{fed.arquivo && <span className="ml-2 text-xs text-ok">✓ {fed.arquivo.name}</span>}</div>
                <button className="btn sm:col-span-2" onClick={enviarFederacao}>Enviar</button>
              </div>
            )}
            <ul className="space-y-2">
              {cartoes.filter((c) => c.tipo === "federacao").map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{c.entidade}{c.numero ? ` nº ${c.numero}` : ""} <span className="text-sm text-suave">{c.valida_ate ? `até ${dataBR(c.valida_ate)}` : ""}</span></span>
                  <span className="flex gap-2">
                    <span className={`chip ${c.ativa ? "border-ok" : ""}`}>{c.ativa ? "ativa" : "histórico"}</span>
                    {c.imagem_url && <button className="text-sm underline" onClick={() => abrirAnexo(sb, c.imagem_url)}>Ver</button>}
                  </span>
                </li>
              ))}
              {!cartoes.some((c) => c.tipo === "federacao") && <p className="text-suave">Nenhuma carteirinha de federação enviada.</p>}
            </ul>
          </section>

          {/* Histórico */}
          <section className="rounded-2xl bg-painel p-4">
            <h2 className="mb-3 text-2xl font-bold">Histórico da academia</h2>
            <ul className="space-y-1">
              {cartoes.filter((c) => c.tipo === "academia").map((c) => (
                <li key={c.id} className="flex justify-between">
                  <span>Carteirinha {c.ano}</span>
                  <span className="flex gap-2 text-sm">
                    <span className={c.ativa ? "text-ok" : "text-suave"}>{c.ativa ? "ativa" : "antiga"}</span>
                    {c.imagem_url && <button className="underline" onClick={() => abrirAnexo(sb, c.imagem_url)}>Ver</button>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

export default function Pagina() {
  return <Suspense><Carteirinha /></Suspense>;
}
