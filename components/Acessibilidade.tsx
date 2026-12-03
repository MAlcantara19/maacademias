"use client";
import { useEffect, useState } from "react";
import { toast } from "@/lib/toast";

// Letra maior, contraste alto e vibração: escolha de cada pessoa, só neste aparelho
// (pensando nos pais e avós). O layout raiz aplica antes de desenhar a tela (lib/acessibilidade.ts).


export function aplicarAcessibilidade() {
  try {
    const d = document.documentElement;
    const letra = localStorage.getItem("ma_letra") || "";
    if (letra) d.dataset.letra = letra; else delete d.dataset.letra;
    if (localStorage.getItem("ma_contraste") === "alto") d.dataset.contraste = "alto"; else delete d.dataset.contraste;
  } catch { /* */ }
}

export function PainelAcessibilidade({ className = "" }: { className?: string }) {
  const [aberto, setAberto] = useState(false);
  const [letra, setLetra] = useState("");
  const [contraste, setContraste] = useState(false);
  const [vibra, setVibra] = useState(true);
  useEffect(() => {
    try {
      setLetra(localStorage.getItem("ma_letra") || "");
      setContraste(localStorage.getItem("ma_contraste") === "alto");
      setVibra(localStorage.getItem("ma_vibrar") !== "off");
    } catch { /* */ }
  }, [aberto]);
  function guardar(k: string, v: string) {
    try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* */ }
    aplicarAcessibilidade();
  }
  return (
    <>
      <button className={className} onClick={() => setAberto(true)}>👓 Letra e contraste</button>
      {aberto && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 sm:items-center" onClick={() => setAberto(false)}>
          <div className="w-full max-w-md space-y-4 rounded-t-3xl bg-painel p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-left text-texto sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h2 className="text-2xl font-bold">👓 Letra e contraste</h2><button className="rounded-full bg-painel2 px-3 py-1" onClick={() => setAberto(false)} aria-label="Fechar">✕</button></div>
            <div>
              <p className="rotulo">Tamanho da letra</p>
              <div className="grid grid-cols-3 gap-2">
                {[["", "Normal", "text-base"], ["grande", "Grande", "text-lg"], ["enorme", "Enorme", "text-xl"]].map(([v, r, c]) => (
                  <button key={v} className={`rounded-xl border-2 p-3 font-semibold ${c}`} style={{ borderColor: letra === v ? "var(--cor)" : "var(--color-linha)" }}
                    onClick={() => { setLetra(v); guardar("ma_letra", v); }}>A<span className="block text-xs font-normal text-suave">{r}</span></button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between gap-3 rounded-xl bg-painel2 p-3">
              <span><b className="block">Contraste alto</b><span className="text-sm text-suave">Fundo preto e letras brancas, mais fácil de ler no sol.</span></span>
              <input type="checkbox" className="h-6 w-6" checked={contraste} onChange={(e) => { setContraste(e.target.checked); guardar("ma_contraste", e.target.checked ? "alto" : ""); }} />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-xl bg-painel2 p-3">
              <span><b className="block">Vibrar ao tocar</b><span className="text-sm text-suave">Uma vibradinha ao marcar presença, salvar e dar baixa (Android).</span></span>
              <input type="checkbox" className="h-6 w-6" checked={vibra} onChange={(e) => { setVibra(e.target.checked); guardar("ma_vibrar", e.target.checked ? "" : "off"); if (e.target.checked) toast("Vibração ligada.", { tipo: "ok" }); }} />
            </label>
            <p className="text-xs text-suave">Vale só neste aparelho. Dá para mudar quando quiser.</p>
          </div>
        </div>
      )}
    </>
  );
}
