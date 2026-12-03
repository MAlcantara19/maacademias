"use client";
import { useEffect, useState } from "react";
import { grausDaFaixa, textoGraduacao, type InfoFaixa } from "@/lib/faixasArtes";

// Escolha de faixa + graus (ou dan). Devolve o texto pronto,
// ex.: "Faixa preta 3º dan", "Faixa roxa 2 graus", "Faixa coral 6º dan".
// Cada faixa pode ter o próprio dan (judô: preta 1º–5º, coral 6º–8º, vermelha 9º–10º).
export function SeletorGraduacao({ faixas, grausMax = 4, info, valor, onChange }: { faixas: string[]; grausMax?: number; info?: InfoFaixa[] | null; valor?: string; onChange: (t: string) => void }) {
  const [faixa, setFaixa] = useState("");
  const [grau, setGrau] = useState(0);

  // tenta reconhecer o texto já salvo (a faixa de nome mais comprido primeiro: "coral vermelha e preta" antes de "vermelha")
  useEffect(() => {
    if (!valor) return;
    const v = valor.toLowerCase();
    const f = [...faixas].sort((a, b) => b.length - a.length).find((x) => v.includes(x.toLowerCase()));
    if (f) setFaixa(f);
    const n = valor.match(/(\d+)/);
    if (n) setGrau(Number(n[1]));
  }, []); // eslint-disable-line

  const g = faixa ? grausDaFaixa(faixas, info, faixa, grausMax) : null;
  const opcoes = !g ? [0] : g.tipo === "dan" ? Array.from({ length: g.ate - g.de + 1 }, (_, i) => g.de + i) : Array.from({ length: g.max + 1 }, (_, i) => i);
  function avisar(f: string, n: number) {
    if (!f) return onChange("");
    onChange(textoGraduacao(f, n, grausDaFaixa(faixas, info, f, grausMax)));
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      <select className="campo" value={faixa} onChange={(e) => {
        const f = e.target.value; const x = f ? grausDaFaixa(faixas, info, f, grausMax) : null;
        const n = x?.tipo === "dan" ? x.de : 0; setFaixa(f); setGrau(n); avisar(f, n);
      }} aria-label="Faixa">
        <option value="">Faixa…</option>
        {faixas.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
      <select className="campo" value={grau} disabled={!faixa || opcoes.length < 2} onChange={(e) => { const n = Number(e.target.value); setGrau(n); avisar(faixa, n); }} aria-label={g?.tipo === "dan" ? "Dan" : "Graus"}>
        {opcoes.map((n) => <option key={n} value={n}>{g?.tipo === "dan" ? `${n}º ${g.palavra}` : n === 0 ? "Sem grau" : `${n} grau${n > 1 ? "s" : ""}`}</option>)}
      </select>
    </div>
  );
}
