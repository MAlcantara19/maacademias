"use client";
import { useEffect, useState } from "react";
import { falar } from "@/lib/fala";
import { CLASSIFICACOES, nomeGrupo } from "@/lib/tecnicas";

// Família da técnica para mostrar e falar: "Ashi-waza" (sem a explicação entre parênteses)
export const familiaDe = (t: any) => (t.classificacao && CLASSIFICACOES[t.classificacao]?.split(" (")[0]) || nomeGrupo(t.grupo).split(" (")[0];
// Busca no YouTube: "Ko-soto-gari Kodokan" (no judô) ou "Kimura jiu-jitsu"
export const buscaVideo = (t: any, modalidade?: string) => {
  const nome = t.nome_original || t.nome;
  const extra = /jud/i.test(modalidade || "") ? "Kodokan" : modalidade || "";
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${nome} ${extra}`.trim())}`;
};

// Cartão da técnica (abre por cima da lista): ficha grande, pronúncia, família, vídeo
export function CartaoTecnica({ t, cor, modalidade, onFechar, onAnterior, onProxima, onFaixa, extra }: {
  t: any; cor?: string | null; modalidade?: string; onFechar: () => void; onAnterior?: () => void; onProxima?: () => void;
  onFaixa?: (faixa: string) => void; extra?: React.ReactNode;
}) {
  const [familia, setFamilia] = useState(true);
  const [zoom, setZoom] = useState(false);
  const nome = t.nome_original || t.nome;
  const fam = familiaDe(t);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFechar();
      if (e.key === "ArrowLeft") onAnterior?.();
      if (e.key === "ArrowRight") onProxima?.();
    };
    window.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", tecla); document.body.style.overflow = antes; };
  }, [onFechar, onAnterior, onProxima]);

  function ouvir(genero: "feminina" | "masculina") {
    falar(nome, t.kana, genero);
    if (familia && fam) falar(fam, null, genero, { fila: true });
  }
  const grande = String(t.imagem_url || "").replace("sz=w1000", "sz=w2000");

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={onFechar} role="dialog" aria-modal aria-label={nome}>
      <div className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-t-3xl bg-painel p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-4xl font-extrabold leading-tight">{nome}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-suave">
              {fam}
              {t.faixa && <><span>·</span><span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full border border-black/20" style={{ background: cor || "var(--cor)" }} />Faixa {String(t.faixa).toLowerCase()}</span></>}
              {t.conjunto && <><span>·</span><span>{t.conjunto}</span></>}
            </p>
            {t.nome_original && t.nome && t.nome !== t.nome_original && <p className="text-sm text-suave">“{t.nome}”</p>}
          </div>
          <button className="shrink-0 rounded-full bg-painel2 px-3 py-2 text-lg" onClick={onFechar} aria-label="Fechar">✕</button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className="btn-sec border-dashed text-sm" onClick={() => ouvir("feminina")}>🔊 Voz feminina</button>
          <button className="btn-sec border-dashed text-sm" onClick={() => ouvir("masculina")}>🔊 Voz masculina</button>
          <label className="flex items-center gap-2 text-sm text-suave"><input type="checkbox" checked={familia} onChange={(e) => setFamilia(e.target.checked)} /> ler também a família ({fam})</label>
        </div>

        {t.imagem_url ? (
          <div className="relative mt-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={zoom ? grande : t.imagem_url} alt={`Ficha: ${nome}`} onClick={() => setZoom(!zoom)}
              className={`w-full rounded-2xl bg-white object-contain ${zoom ? "cursor-zoom-out" : "max-h-[60dvh] cursor-zoom-in"}`} />
            <a href={grande} target="_blank" rel="noreferrer" className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-xl text-white" aria-label="Abrir a ficha em tamanho grande">🔍</a>
          </div>
        ) : (
          <div className="mt-4 flex h-40 items-center justify-center rounded-2xl text-5xl" style={{ background: `linear-gradient(135deg, ${cor || "var(--cor)"}, #111827)` }} aria-hidden>🥋</div>
        )}

        {t.descricao && <p className="mt-3 text-suave">{t.descricao}</p>}

        <div className="mt-4 flex flex-wrap gap-2">
          {t.video_url && <a href={t.video_url} target="_blank" rel="noreferrer" className="btn">▶ Ver vídeo</a>}
          <a href={buscaVideo(t, modalidade)} target="_blank" rel="noreferrer" className={t.video_url ? "btn-sec" : "btn"}>▶ Buscar vídeo no YouTube</a>
          {t.faixa && onFaixa && <button className="btn-sec" onClick={() => onFaixa(t.faixa)}>📘 Ver toda a matéria da faixa {String(t.faixa).toLowerCase()}</button>}
        </div>

        {extra}

        {(onAnterior || onProxima) && (
          <div className="mt-4 flex justify-between border-t border-linha pt-3 text-sm">
            <button className="btn-sec px-3 py-1.5" disabled={!onAnterior} onClick={onAnterior}>‹ Anterior</button>
            <button className="btn-sec px-3 py-1.5" disabled={!onProxima} onClick={onProxima}>Próxima ›</button>
          </div>
        )}
      </div>
    </div>
  );
}
