"use client";
import { useId } from "react";
import { resolverFaixa, useEstiloFaixa, type Estilo } from "@/lib/estiloFaixa";
import type { Padrao } from "@/lib/faixasArtes";

// Desenho da faixa amarrada (nó no meio e as duas pontas caídas), como a faixa de verdade.
// Jiu-jitsu: ponteira preta perto da ponta com os graus brancos (na preta, ponteira vermelha).
// Judô: graus em listras direto na ponta, sem ponteira. Muay Thai: prajied (braçadeira).
export function FaixaDesenho({ cor, faixa, modalidade, graus = 0, estilo, largura = 160, className = "", titulo, cor2, padrao }: {
  cor?: string | null; faixa?: string | null; modalidade?: string | null; graus?: number | null; estilo?: Estilo;
  largura?: number | string; className?: string; titulo?: string; cor2?: string; padrao?: Padrao;
}) {
  const ctx = useEstiloFaixa();
  const r = resolverFaixa(ctx, { cor, faixa, modalidade, estilo });
  const c1 = r.cor.startsWith("var(") ? "#7c3aed" : r.cor;
  // cor2 passada (mesmo vazia) manda; sem ela, vem do cadastro da modalidade
  const c2 = cor2 !== undefined ? cor2 || undefined : r.cor2;
  const pad = cor2 !== undefined ? padrao : r.padrao;
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const n = Math.max(0, Math.min(10, graus || 0));
  const rotulo = titulo || (r.nome || faixa ? `Faixa ${String(r.nome || faixa).toLowerCase()}${n ? ` com ${n} grau${n > 1 ? "s" : ""}` : ""}` : "Faixa");
  const alt = typeof largura === "number" ? Math.round(largura * 0.55) : undefined;

  const defs = (
    <defs>
      <linearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff" stopOpacity=".28" /><stop offset=".45" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".22" />
      </linearGradient>
      <linearGradient id={`v${id}`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fff" stopOpacity=".25" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".22" />
      </linearGradient>
    </defs>
  );

  // pedaço de pano deitado (cinto e nó)
  const Deitado = ({ x, y, w, h, rx = 3, nó = false }: { x: number; y: number; w: number; h: number; rx?: number; nó?: boolean }) => {
    const blocos: React.ReactNode[] = [];
    if (c2 && pad === "blocos") { const b = nó ? w / 2 : 16; for (let k = 0; x + k * 2 * b + b < x + w; k++) blocos.push(<rect key={k} x={x + k * 2 * b + b} y={y} width={Math.min(b, x + w - (x + k * 2 * b + b))} height={h} fill={c2} />); }
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} rx={rx} fill={c1} />
        {c2 && pad === "meio" && <rect x={x} y={y + h * 0.36} width={w} height={h * 0.28} fill={c2} />}
        {c2 && pad === "metade" && <rect x={x} y={y + h / 2} width={w} height={h / 2} fill={c2} />}
        {blocos}
        {!nó && <><line x1={x + 2} x2={x + w - 2} y1={y + h * 0.22} y2={y + h * 0.22} stroke="#000" strokeOpacity=".16" strokeWidth=".8" />
          <line x1={x + 2} x2={x + w - 2} y1={y + h * 0.78} y2={y + h * 0.78} stroke="#000" strokeOpacity=".16" strokeWidth=".8" /></>}
        <rect x={x} y={y} width={w} height={h} rx={rx} fill={`url(#h${id})`} />
        <rect x={x} y={y} width={w} height={h} rx={rx} fill="none" stroke="#000" strokeOpacity=".45" strokeWidth="1" />
      </g>
    );
  };

  // ponta caída: em pé no próprio eixo (y cresce para a ponta), depois girada
  const Ponta = ({ tx, ty, giro, w, L, comGraus }: { tx: number; ty: number; giro: number; w: number; L: number; comGraus: boolean }) => {
    const x0 = -w / 2;
    const blocos: React.ReactNode[] = [];
    if (c2 && pad === "blocos") { const b = 12; for (let k = 0; k * 2 * b + b < L; k++) blocos.push(<rect key={k} x={x0} y={k * 2 * b + b} width={w} height={Math.min(b, L - (k * 2 * b + b))} fill={c2} />); }
    let marcas: React.ReactNode = null;
    if (comGraus) {
      if (r.estilo === "barra") {
        const p0 = L * 0.46, p1 = L * 0.86, livre = p1 - p0 - 6;
        const passo = n ? Math.min(6, livre / n) : 0, larg = Math.max(1.6, passo * 0.48);
        marcas = (
          <g>
            <rect x={x0} y={p0} width={w} height={p1 - p0} fill={r.preta ? "#c81e1e" : "#0a0a0a"} />
            {Array.from({ length: n }).map((_, i) => <rect key={i} x={x0} y={p0 + 4 + i * passo} width={w} height={larg} fill="#f8f8f8" />)}
          </g>
        );
      } else if ((r.estilo === "branco" || r.estilo === "colorido") && !r.dan && n > 0) {
        const corGrau = r.estilo === "colorido" ? r.proxima : "#ffffff";
        const passo = Math.min(5.5, (L * 0.36) / n);
        marcas = <g>{Array.from({ length: n }).map((_, i) => <rect key={i} x={x0} y={L * 0.84 - i * passo - 3} width={w} height={Math.max(1.8, passo * 0.55)} fill={corGrau} stroke="#000" strokeOpacity=".35" strokeWidth=".5" />)}</g>;
      }
    }
    return (
      <g transform={`translate(${tx} ${ty}) rotate(${giro})`}>
        <rect x={x0} y={0} width={w} height={L} rx={2} fill={c1} />
        {c2 && pad === "meio" && <rect x={-w * 0.14} y={0} width={w * 0.28} height={L} fill={c2} />}
        {c2 && pad === "metade" && <rect x={0} y={0} width={w / 2} height={L} fill={c2} />}
        {c2 && pad === "ponta" && <rect x={x0} y={L * 0.8} width={w} height={L * 0.2} fill={c2} />}
        {blocos}
        <line x1={x0 + w * 0.22} x2={x0 + w * 0.22} y1={2} y2={L - 2} stroke="#000" strokeOpacity=".16" strokeWidth=".8" />
        <line x1={x0 + w * 0.78} x2={x0 + w * 0.78} y1={2} y2={L - 2} stroke="#000" strokeOpacity=".16" strokeWidth=".8" />
        {marcas}
        <rect x={x0} y={0} width={w} height={L} rx={2} fill={`url(#v${id})`} />
        <rect x={x0} y={0} width={w} height={L} rx={2} fill="none" stroke="#000" strokeOpacity=".45" strokeWidth="1" />
      </g>
    );
  };

  if (r.estilo === "prajied") {
    // braçadeira do muay thai: argola de corda torcida, nó do lado e duas pontinhas
    return (
      <svg viewBox="0 0 200 110" width={largura} height={alt} className={className} role="img" aria-label={titulo || `Prajied ${String(r.nome || faixa || "").toLowerCase()}`}>
        {defs}
        <ellipse cx="96" cy="50" rx="62" ry="28" fill="none" stroke="#000" strokeOpacity=".45" strokeWidth="15" />
        <ellipse cx="96" cy="50" rx="62" ry="28" fill="none" stroke={c1} strokeWidth="13" />
        {c2 && pad === "blocos" && <ellipse cx="96" cy="50" rx="62" ry="28" fill="none" stroke={c2} strokeWidth="13" strokeDasharray="10 10" />}
        {c2 && (pad === "meio" || pad === "metade") && <ellipse cx="96" cy="50" rx="62" ry="28" fill="none" stroke={c2} strokeWidth="5" />}
        <ellipse cx="96" cy="50" rx="62" ry="28" fill="none" stroke="#000" strokeOpacity=".18" strokeWidth="13" strokeDasharray="2 7" />
        <Ponta tx={156} ty={56} giro={-20} w={10} L={40} comGraus={false} />
        <Ponta tx={160} ty={54} giro={-48} w={10} L={36} comGraus={false} />
        <circle cx="157" cy="52" r="10" fill={c1} stroke="#000" strokeOpacity=".45" />
        <circle cx="157" cy="52" r="10" fill={`url(#h${id})`} />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 200 110" width={largura} height={alt} className={className} role="img" aria-label={rotulo}>
      {defs}
      <Deitado x={6} y={18} w={188} h={22} />
      <Ponta tx={94} ty={38} giro={30} w={22} L={60} comGraus={false} />
      <Ponta tx={106} ty={38} giro={-30} w={22} L={60} comGraus />
      <Deitado x={84} y={12} w={32} h={34} rx={6} nó />
      <path d="M89 17 L111 41" stroke="#000" strokeOpacity=".28" strokeWidth="2" strokeLinecap="round" />
      <path d="M88 15 L100 13" stroke="#fff" strokeOpacity=".35" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
