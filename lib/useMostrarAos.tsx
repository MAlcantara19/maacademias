"use client";
import { useEffect, useRef, useState } from "react";

// Listas longas (300 alunos, muitas mensalidades): desenha aos poucos, conforme a pessoa rola a tela.
export function useMostrarAos<T>(lista: T[], porVez = 40) {
  const [n, setN] = useState(porVez);
  const alvo = useRef<HTMLDivElement>(null);
  useEffect(() => { setN(porVez); }, [lista, porVez]);
  useEffect(() => {
    const el = alvo.current;
    if (!el || n >= lista.length) return;
    const ob = new IntersectionObserver((e) => { if (e[0]?.isIntersecting) setN((x) => x + porVez); }, { rootMargin: "600px" });
    ob.observe(el);
    return () => ob.disconnect();
  }, [n, lista.length, porVez]);
  // elemento (não componente): o React reaproveita a mesma div e o observador continua valendo
  const sentinela = n < lista.length ? (
    <div ref={alvo} className="flex justify-center py-3">
      <button className="btn-sec text-sm" onClick={() => setN((x) => x + porVez)}>Mostrar mais ({lista.length - n})</button>
    </div>
  ) : null;
  return { visiveis: lista.slice(0, n), sentinela, total: lista.length };
}
