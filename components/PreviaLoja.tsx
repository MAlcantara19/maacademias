"use client";
import { useEffect, useState } from "react";

// Loja provisória (dá para trocar o link no painel master)
export const LOJA_PADRAO = "https://maonlinestore.vercel.app/vitraforma";

// Cartão de prévia do site (título, descrição e imagem) + abrir a loja.
// Se o site deixar, mostra a loja ao vivo dentro do app.
export function PreviaLoja({ url, altura = 420, compacta = false }: { url: string; altura?: number; compacta?: boolean }) {
  const [p, setP] = useState<any>(null);
  const [aoVivo, setAoVivo] = useState(false);
  useEffect(() => {
    let vivo = true;
    setP(null); setAoVivo(false);
    if (!/^https:\/\//i.test(url)) { setP({ erro: "O link precisa começar com https://" }); return; }
    const t = setTimeout(() => {
      fetch(`/api/previa-link?url=${encodeURIComponent(url)}`).then((r) => r.json()).then((j) => vivo && setP(j)).catch(() => vivo && setP({ erro: "Sem prévia agora." }));
    }, 400);
    return () => { vivo = false; clearTimeout(t); };
  }, [url]);

  const site = (() => { try { return new URL(url).hostname; } catch { return url; } })();
  return (
    <div className="overflow-hidden rounded-2xl border border-linha bg-painel">
      {aoVivo && p?.embutivel ? (
        <iframe src={url} title="Loja" className="w-full bg-white" style={{ height: altura }} loading="lazy" />
      ) : (
        <a href={url} target="_blank" rel="noopener noreferrer" className="block">
          {!compacta && (
            <div className="flex items-center justify-center bg-white" style={{ height: Math.round(altura * 0.55) }}>
              {p?.imagem
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={p.imagem} alt="" className="h-full w-full object-contain p-4" loading="lazy" />
                : <span className="text-6xl" aria-hidden>{p ? "🛍️" : "⏳"}</span>}
            </div>
          )}
          <div className="flex items-center gap-3 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p?.icone ? <img src={p.icone} alt="" className="h-10 w-10 shrink-0 rounded-lg bg-white object-contain" /> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-painel2 text-xl">🛍️</span>}
            <span className="min-w-0 flex-1">
              <b className="block truncate">{p?.titulo || (p ? site : "Carregando a prévia…")}</b>
              <span className="block truncate text-sm text-suave">{p?.descricao || p?.erro || site}</span>
            </span>
            <span className="btn shrink-0 px-3 py-1.5 text-sm">Abrir ↗</span>
          </div>
        </a>
      )}
      {p?.embutivel && <button className="w-full border-t border-linha py-2 text-xs text-suave underline" onClick={() => setAoVivo(!aoVivo)}>{aoVivo ? "Ver o cartão" : "Ver a loja aqui dentro"}</button>}
    </div>
  );
}
