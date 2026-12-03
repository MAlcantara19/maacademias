"use client";
import { forwardRef, useEffect, useRef, useState } from "react";
import { FaixaDesenho } from "@/components/FaixaDesenho";
import { QR } from "@/components/QR";
import { useEstiloFaixa } from "@/lib/estiloFaixa";
import { grausDaFaixa, textoGraduacao } from "@/lib/faixasArtes";

// Configuração da carteirinha (fica em academias.carteirinha)
export type ConfigCartao = {
  modelo?: "cartao" | "cracha" | "classico" | "faixa" | "claro"; // os três últimos são antigos e viram "cartao"
  tema?: "escuro" | "claro";
  cor?: string;            // cor de destaque (padrão: cor da academia)
  logo?: boolean;          // mostrar a logo
  nome_completo?: boolean; // nome completo (desligado: apelido ou nome e sobrenome)
  faixa?: boolean;         // desenho da faixa com os graus
  nascimento?: boolean;    // só o ano de nascimento
  desde?: boolean; modalidade?: boolean; qr?: boolean;
  fundo_foto?: boolean;    // (antigo) usa a foto de capa de fundo
  fundo?: "logo" | "capa" | "imagem" | "nenhum"; // fundo do cartão (padrão: logo da academia)
  fundo_url?: string;      // imagem própria escolhida para o fundo
  fundo_forca?: number;    // 5 a 40 (% de destaque da imagem de fundo)
  frase?: string;          // frase curta no rodapé
  verso?: boolean;         // verso com as informações da academia (Completo)
  verso_texto?: string;
};

export const MODELOS_CARTAO = [
  { id: "cartao", nome: "Cartão", texto: "Deitado, estilo documento de identificação" },
  { id: "cracha", nome: "Crachá", texto: "Em pé, foto grande e nome em destaque" },
] as const;

// O que pode ser ligado e desligado na frente da carteirinha
export const CAMPOS_CARTAO = [
  ["nome_completo", "Nome completo"], ["faixa", "Faixa e graus"], ["nascimento", "Ano de nascimento"],
  ["modalidade", "Modalidade"], ["desde", "Aluno desde"], ["qr", "QR Code"], ["logo", "Logo da academia"],
] as const;

export const modeloDoCartao = (cfg: ConfigCartao): "cartao" | "cracha" => (cfg.modelo === "cracha" ? "cracha" : "cartao");
export const temaDoCartao = (cfg: ConfigCartao): "escuro" | "claro" => cfg.tema || (cfg.modelo === "claro" ? "claro" : "escuro");

type Props = { academia: any; p: any; cfg: ConfigCartao; ano: number; codigo: string };
const COND = "'Barlow Condensed', sans-serif";
const ano4 = (d?: string | null) => (d ? String(d).slice(0, 4) : "");

export const CartaoAluno = forwardRef<HTMLDivElement, Props>(function CartaoAluno({ academia, p, cfg, ano, codigo }, ref) {
  const estilos = useEstiloFaixa();
  const cor = cfg.cor || academia.cores?.primaria || "#7c3aed";
  const modelo = modeloDoCartao(cfg);
  const claro = temaDoCartao(cfg) === "claro";
  const mostra = (k: keyof ConfigCartao) => cfg[k] !== false;
  const tipoFundo = cfg.fundo || (cfg.fundo_foto ? "capa" : "logo");
  const imgFundo = tipoFundo === "capa" ? academia.capa_url : tipoFundo === "imagem" ? cfg.fundo_url : null;
  const forca = Math.max(5, Math.min(40, cfg.fundo_forca ?? 12)) / 100;
  const corTexto = claro ? "#151a23" : "#ffffff";
  const corFaixa = p.cor_faixa || cor;

  // nome: completo, ou o apelido / nome e último sobrenome
  const partes = String(p.nome || "").trim().split(/\s+/);
  const nome = mostra("nome_completo") ? p.nome : p.apelido || (partes.length > 1 ? `${partes[0]} ${partes[partes.length - 1]}` : partes[0]);
  // "Faixa preta 2º dan", "Faixa azul 3 graus" (pelo cadastro da modalidade)
  const mod = (estilos.mods || []).find((m) => m.nome?.trim().toLowerCase() === String(p.faixa_modalidade || "").trim().toLowerCase());
  const graduacao = !p.faixa ? "" : mod ? textoGraduacao(p.faixa, p.grau || 0, grausDaFaixa(mod.graduacoes, mod.info, p.faixa, 4))
    : `Faixa ${String(p.faixa).toLowerCase()}${p.grau ? ` · ${p.grau}º grau` : ""}`;
  const modalidade = p.faixa_modalidade || (p.modalidades || []).join(", ");
  const campos = [
    mostra("nascimento") && ano4(p.nascimento) && { r: "Nascimento", v: ano4(p.nascimento) },
    mostra("modalidade") && modalidade && { r: "Modalidade", v: modalidade },
    mostra("desde") && ano4(p.aluno_desde) && { r: "Aluno desde", v: ano4(p.aluno_desde) },
  ].filter(Boolean) as { r: string; v: string }[];

  const Campo = ({ r, v }: { r: string; v: string }) => (
    <div className="min-w-0">
      <p className="text-[7.5px] font-bold uppercase leading-none tracking-[.12em] opacity-60">{r}</p>
      <p className="mt-0.5 truncate text-[11px] font-semibold leading-tight">{v}</p>
    </div>
  );
  const Logo = ({ t = 28 }: { t?: number }) => mostra("logo") && academia.logo_url
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={academia.logo_url} alt="" crossOrigin="anonymous" style={{ width: t, height: t }} className="shrink-0 rounded-md object-contain" />
    : null;
  const Foto = ({ className }: { className: string }) => (
    <div className={`shrink-0 overflow-hidden rounded-xl ${className}`} style={{ background: claro ? "#eef0f4" : "rgba(255,255,255,.1)", boxShadow: `0 0 0 3px ${corFaixa}, 0 6px 16px rgba(0,0,0,.25)` }}>
      {p.foto
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={p.foto} alt="" crossOrigin="anonymous" className="h-full w-full object-cover" />
        : <div className="flex h-full items-center justify-center text-3xl opacity-60">🥋</div>}
    </div>
  );
  const Desenho = ({ className }: { className: string }) => mostra("faixa") && p.faixa ? (
    <div className={`shrink-0 ${className}`}><FaixaDesenho cor={p.cor_faixa} faixa={p.faixa} modalidade={p.faixa_modalidade} graus={p.grau || 0} largura="100%" className="block h-auto w-full" /></div>
  ) : null;

  // fundo: logo grande e clarinha no centro, ou a capa/uma imagem escolhida bem suave
  const camadaFoto = imgFundo ? (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imgFundo} alt="" crossOrigin="anonymous" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0" style={{ background: claro ? `rgba(255,255,255,${1 - forca * 1.4})` : `rgba(10,14,30,${1 - forca * 1.6})` }} />
    </>
  ) : tipoFundo === "logo" && academia.logo_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={academia.logo_url} alt="" crossOrigin="anonymous" className="pointer-events-none absolute left-1/2 top-1/2 h-[78%] w-[78%] -translate-x-1/2 -translate-y-1/2 object-contain" style={{ opacity: forca }} />
  ) : null;
  // tramado fininho de documento (some na impressão comum, dá cara de identidade)
  const trama = <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: `repeating-linear-gradient(135deg, ${claro ? "rgba(0,0,0,.035)" : "rgba(255,255,255,.035)"} 0 1px, transparent 1px 7px)` }} />;
  const fundo = claro ? "#ffffff" : `linear-gradient(135deg, #121a36 0%, #121a36 55%, ${cor} 140%)`;
  const tamanhoNome = (max: number) => { const n = String(nome || "").length; return n > 30 ? max - 5 : n > 22 ? max - 3 : max; };

  if (modelo === "cracha") {
    return (
      <div ref={ref} className="relative w-[230px] overflow-hidden rounded-2xl" style={{ aspectRatio: "54 / 85.6", background: fundo, color: corTexto, fontFamily: "Barlow, sans-serif", border: claro ? "1px solid #dfe3ea" : undefined }}>
        {camadaFoto}{trama}
        <div className="relative flex h-full flex-col items-center text-center">
          <div className="flex w-full items-center justify-center gap-2 px-3 py-2 text-white" style={{ background: cor }}>
            <Logo t={22} />
            <span style={{ fontFamily: COND }} className="truncate text-[15px] font-extrabold leading-none">{academia.nome}</span>
          </div>
          <div className="mt-3"><Foto className="h-[134px] w-[108px]" /></div>
          <p style={{ fontFamily: COND, fontSize: tamanhoNome(22) }} className="mt-2.5 line-clamp-2 px-3 font-extrabold uppercase leading-[1.02]">{nome}</p>
          {mostra("faixa") && p.faixa && (
            <div className="mt-1 flex flex-col items-center">
              <Desenho className="-mb-3.5 -mt-1 w-[112px]" />
              <p className="text-[10px] font-semibold opacity-85">{graduacao}</p>
            </div>
          )}
          <div className="mt-auto flex w-full items-end gap-2 px-3 pb-2.5 text-left">
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-2 gap-y-1">
              {campos.map((c) => <Campo key={c.r} {...c} />)}
              <Campo r="Validade" v={String(ano)} />
            </div>
            {mostra("qr") && <div className="shrink-0 rounded-md bg-white p-0.5"><QR texto={codigo} tamanho={46} /></div>}
          </div>
          {cfg.frase && <p className="-mt-1 px-3 pb-1.5 text-[8.5px] opacity-70">{cfg.frase}</p>}
          <div className="h-1.5 w-full" style={{ background: corFaixa }} />
        </div>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative w-[340px] overflow-hidden rounded-2xl sm:w-[428px]" style={{ aspectRatio: "85.6 / 54", background: fundo, color: corTexto, fontFamily: "Barlow, sans-serif", border: claro ? "1px solid #dfe3ea" : undefined }}>
      {camadaFoto}{trama}
      {claro && <div className="absolute inset-x-0 top-0 h-1.5" style={{ background: cor }} />}
      <div className="relative flex h-full flex-col px-3.5 pb-3 pt-3 sm:px-4">
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <Logo />
            <span className="min-w-0">
              <span style={{ fontFamily: COND }} className="block truncate text-[17px] font-extrabold leading-none">{academia.nome}</span>
              <span className="block text-[7.5px] font-bold uppercase tracking-[.2em] opacity-60">Carteira do atleta</span>
            </span>
          </span>
          <span className="numero shrink-0 rounded-md px-1.5 py-0.5 text-xs font-bold" style={{ background: claro ? "#eef0f4" : "rgba(255,255,255,.12)" }}>{ano}</span>
        </div>
        <div className="mt-2.5 flex min-h-0 flex-1 gap-3">
          <Foto className="h-[108px] w-[84px] sm:h-[134px] sm:w-[104px]" />
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-[7.5px] font-bold uppercase leading-none tracking-[.12em] opacity-60">Nome</p>
            <p style={{ fontFamily: COND, fontSize: tamanhoNome(19) }} className="mt-0.5 line-clamp-2 font-extrabold uppercase leading-[1.02]">{nome}</p>
            {mostra("faixa") && p.faixa && (
              <div className="flex items-center gap-1.5">
                <Desenho className="-mb-3 -mt-1 w-[92px] sm:-mb-4 sm:w-[116px]" />
                <p className="min-w-0 text-[10px] font-semibold leading-tight opacity-85">{graduacao}</p>
              </div>
            )}
            <div className="mt-auto flex items-end gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-2 gap-y-1">{campos.map((c) => <Campo key={c.r} {...c} />)}</div>
              {mostra("qr") && <div className="shrink-0 rounded-md bg-white p-0.5"><QR texto={codigo} tamanho={52} /></div>}
            </div>
          </div>
        </div>
        {cfg.frase && <p className="mt-1 truncate text-[9px] opacity-70">{cfg.frase}</p>}
      </div>
      <div className="absolute inset-x-0 bottom-0 h-1.5" style={{ background: corFaixa }} />
    </div>
  );
});

// Carteirinha na tela: brilho holográfico que acompanha o dedo/mouse (ou o celular inclinando)
// e, quando tem verso, um toque vira o cartão. O brilho fica só na tela: a imagem baixada sai limpa.
export function CartaoNaTela({ frente, verso, rotulo = "carteirinha" }: { frente: React.ReactNode; verso?: React.ReactNode; rotulo?: string }) {
  const [virada, setVirada] = useState(false);
  const inclina = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (typeof window === "undefined" || !("DeviceOrientationEvent" in window)) return;
    const girou = (e: DeviceOrientationEvent) => {
      const el = inclina.current; if (!el || e.gamma == null || e.beta == null) return;
      el.style.setProperty("--hx", `${50 + Math.max(-45, Math.min(45, e.gamma)) * 1.1}%`);
      el.style.setProperty("--hy", `${50 + Math.max(-45, Math.min(45, e.beta - 40)) * 1.1}%`);
      el.classList.add("holo-mao");
    };
    window.addEventListener("deviceorientation", girou);
    return () => window.removeEventListener("deviceorientation", girou);
  }, []);
  function mover(e: React.PointerEvent) {
    const el = inclina.current; if (!el || e.pointerType === "touch") return;
    const b = el.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
    el.style.transform = `rotateX(${(0.5 - y) * 9}deg) rotateY(${(x - 0.5) * 12}deg)`;
    el.style.setProperty("--hx", `${x * 100}%`); el.style.setProperty("--hy", `${y * 100}%`);
    el.classList.add("holo-mao");
  }
  function sair() { const el = inclina.current; if (el) { el.style.transform = ""; el.classList.remove("holo-mao"); } }
  return (
    <div className="cart-cena inline-flex flex-col items-center">
      <div ref={inclina} className="cart-inclina" onPointerMove={mover} onPointerLeave={sair}>
        <div className={`cart-gira ${virada ? "virada" : ""}`} onClick={() => verso && setVirada(!virada)}
          role={verso ? "button" : undefined} tabIndex={verso ? 0 : undefined} aria-label={verso ? `Virar a ${rotulo}` : undefined}
          onKeyDown={(e) => { if (verso && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setVirada(!virada); } }}
          style={{ cursor: verso ? "pointer" : undefined }}>
          <div className="cart-face relative overflow-hidden rounded-2xl shadow-xl">{frente}<span className="holo holo-auto" aria-hidden /></div>
          {verso && <div className="cart-face cart-verso overflow-hidden rounded-2xl shadow-xl">{verso}<span className="holo holo-auto" aria-hidden /></div>}
        </div>
      </div>
      {verso && <p className="mt-2 text-xs text-suave">👆 Toque para ver {virada ? "a frente" : "o verso"}</p>}
    </div>
  );
}

// Verso da carteirinha (plano Completo): as informações da academia
export const VersoCartao = forwardRef<HTMLDivElement, { academia: any; cfg: ConfigCartao; ano: number }>(function VersoCartao({ academia, cfg, ano }, ref) {
  const cor = cfg.cor || academia.cores?.primaria || "#7c3aed";
  const cracha = modeloDoCartao(cfg) === "cracha";
  const insta = academia.instagram ? `@${String(academia.instagram).replace(/^@/, "")}` : "";
  const linhas = [
    academia.endereco && ["📍", `${academia.endereco}${academia.cidade ? ` — ${academia.cidade}` : ""}`],
    academia.whatsapp && ["📱", academia.whatsapp],
    insta && ["📸", insta],
  ].filter(Boolean) as [string, string][];
  return (
    <div ref={ref} className={`relative overflow-hidden rounded-2xl text-white ${cracha ? "w-[230px]" : "w-[340px] sm:w-[428px]"}`}
      style={{ aspectRatio: cracha ? "54 / 85.6" : "85.6 / 54", background: `linear-gradient(135deg, ${cor} -40%, #121a36 60%)`, fontFamily: "Barlow, sans-serif" }}>
      <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: "repeating-linear-gradient(135deg, rgba(255,255,255,.035) 0 1px, transparent 1px 7px)" }} />
      {academia.logo_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={academia.logo_url} alt="" crossOrigin="anonymous" className="pointer-events-none absolute object-contain" style={cracha ? { width: 150, height: 150, left: "50%", top: "50%", transform: "translate(-50%,-50%)", opacity: 0.08 } : { width: 150, height: 150, right: -20, bottom: -20, opacity: 0.1 }} />
      )}
      <div className={`relative flex h-full flex-col justify-between p-4 text-[11px] leading-snug ${cracha ? "items-center text-center" : ""}`}>
        <div>
          <p style={{ fontFamily: COND }} className="text-lg font-extrabold leading-none">{academia.nome}</p>
          <p className="mt-2 whitespace-pre-line opacity-90">{cfg.verso_texto || "Esta carteirinha é pessoal e intransferível. Apresente na recepção e nos eventos da academia."}</p>
        </div>
        <div className="space-y-0.5 opacity-90">
          {linhas.map(([i, t]) => <p key={i} className={cracha ? "" : "truncate"}>{i} {t}</p>)}
          <p className="numero mt-1 inline-block rounded-md px-1.5 py-0.5 font-bold" style={{ background: "rgba(255,255,255,.12)" }}>Válida até 31/12/{ano}</p>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-1.5" style={{ background: cor }} />
    </div>
  );
});
