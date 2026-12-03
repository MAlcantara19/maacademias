"use client";
import { useEffect, useState } from "react";
import { toast, vibrar, type ToastDados } from "@/lib/toast";

// Onde os avisos flutuantes aparecem (embaixo, acima do menu do celular).
// Também: alert() vira aviso flutuante e os botões principais dão uma vibradinha ao tocar.
export function Toasts() {
  const [lista, setLista] = useState<ToastDados[]>([]);

  useEffect(() => {
    const novo = (e: Event) => {
      const t = (e as CustomEvent<ToastDados>).detail;
      setLista((l) => [...l.filter((x) => x.texto !== t.texto).slice(-2), t]);
      setTimeout(() => setLista((l) => l.filter((x) => x.id !== t.id)), t.ms);
    };
    window.addEventListener("ma-toast", novo);
    // alert() trava a tela; aqui vira um aviso que some sozinho
    const original = window.alert;
    window.alert = (m?: any) => toast(String(m ?? ""));
    // toque com resposta: botão principal, caixinha marcada
    const toque = (e: PointerEvent) => {
      const el = (e.target as HTMLElement)?.closest?.(".btn, input[type=checkbox], input[type=radio], [data-vibrar]");
      if (el && !(el as HTMLButtonElement).disabled) vibrar(8);
    };
    document.addEventListener("pointerdown", toque, { passive: true });
    return () => { window.removeEventListener("ma-toast", novo); window.alert = original; document.removeEventListener("pointerdown", toque); };
  }, []);

  if (!lista.length) return null;
  return (
    <div className="nao-imprimir pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[90] flex flex-col items-center gap-2 px-3 md:bottom-6" role="status" aria-live="polite">
      {lista.map((t) => {
        const cor = t.tipo === "ok" ? "var(--color-ok)" : t.tipo === "erro" ? "var(--color-erro)" : "var(--cor)";
        return (
          <div key={t.id} className="ma-toast pointer-events-auto relative w-full max-w-md overflow-hidden rounded-2xl border border-linha bg-painel text-texto shadow-2xl">
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="ma-ok flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base font-bold text-white" style={{ background: cor }} aria-hidden>
                {t.tipo === "ok" ? "✓" : t.tipo === "erro" ? "!" : "i"}
              </span>
              <p className="min-w-0 flex-1 text-sm font-medium">{t.texto}</p>
              {t.acao && <button className="shrink-0 rounded-xl px-3 py-1.5 text-sm font-bold" style={{ color: cor, background: "var(--color-painel2)" }}
                onClick={() => { t.acao!.fazer(); setLista((l) => l.filter((x) => x.id !== t.id)); }}>{t.acao.rotulo}</button>}
              <button className="shrink-0 px-1 text-suave" aria-label="Fechar aviso" onClick={() => setLista((l) => l.filter((x) => x.id !== t.id))}>✕</button>
            </div>
            <span className="ma-toast-tempo absolute inset-x-0 bottom-0 block h-0.5" style={{ background: cor, animationDuration: `${t.ms}ms` }} />
          </div>
        );
      })}
    </div>
  );
}
