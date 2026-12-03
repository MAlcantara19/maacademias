"use client";
import { useState } from "react";

// Gráficos simples em SVG para o painel do dono: um eixo só, barras finas com a ponta arredondada,
// grade discreta, legenda quando há mais de uma série e o valor aparece ao passar o dedo/mouse.
export type Serie = { nome: string; cor: string };

function Dica({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  return (
    <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-linha bg-painel px-2 py-1 text-xs text-texto shadow-lg" style={{ left: x, top: y - 6 }}>
      {children}
    </div>
  );
}
export function Legenda({ series }: { series: Serie[] }) {
  if (series.length < 2) return null;
  return (
    <div className="mb-2 flex flex-wrap gap-3 text-xs text-suave">
      {series.map((s) => <span key={s.nome} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.cor }} />{s.nome}</span>)}
    </div>
  );
}
const passo = (max: number) => { const b = Math.pow(10, Math.floor(Math.log10(Math.max(1, max)))); const n = max / b; return (n <= 2 ? 0.5 : n <= 5 ? 1 : 2) * b; };

// Colunas (uma ou mais séries lado a lado)
export function Colunas({ rotulos, series, valores, formato = (n) => String(n), altura = 180 }: {
  rotulos: string[]; series: Serie[]; valores: number[][]; formato?: (n: number) => string; altura?: number;
}) {
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const W = 600, H = altura, esq = 40, base = H - 22, topo = 8;
  const max = Math.max(1, ...valores.flat());
  const p = passo(max), teto = Math.ceil(max / p) * p;
  const grupo = (W - esq) / rotulos.length, larg = Math.max(3, Math.min(22, (grupo - 6) / series.length - 2));
  const y = (v: number) => base - (v / teto) * (base - topo);
  return (
    <div className="relative">
      <Legenda series={series} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={series.map((s) => s.nome).join(" e ")} onMouseLeave={() => setHover(null)}>
        {Array.from({ length: Math.round(teto / p) + 1 }).map((_, k) => (
          <g key={k}><line x1={esq} x2={W} y1={y(k * p)} y2={y(k * p)} stroke="currentColor" className="text-linha" strokeWidth={k === 0 ? 1 : 0.5} />
            <text x={esq - 6} y={y(k * p) + 4} textAnchor="end" fontSize="10" fill="currentColor" className="text-suave">{formato(k * p)}</text></g>
        ))}
        {rotulos.map((r, i) => {
          const x0 = esq + i * grupo + (grupo - series.length * (larg + 2)) / 2;
          return (
            <g key={r} onMouseEnter={(e) => { const b = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect(); setHover({ i, x: ((esq + i * grupo + grupo / 2) / W) * b.width, y: (y(Math.max(...valores.map((v) => v[i] || 0))) / H) * b.height }); }}
              onClick={(e) => { const b = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect(); setHover({ i, x: ((esq + i * grupo + grupo / 2) / W) * b.width, y: (y(Math.max(...valores.map((v) => v[i] || 0))) / H) * b.height }); }}>
              <rect x={esq + i * grupo} y={topo} width={grupo} height={base - topo} fill="transparent" />
              {series.map((s, k) => { const v = valores[k]?.[i] || 0; const h = base - y(v); return v > 0 ? <path key={s.nome} d={barraArredondada(x0 + k * (larg + 2), y(v), larg, h)} fill={s.cor} opacity={hover && hover.i !== i ? 0.55 : 1} /> : null; })}
              {(rotulos.length <= 12 || i % 2 === 0) && <text x={esq + i * grupo + grupo / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="currentColor" className="text-suave">{r}</text>}
            </g>
          );
        })}
      </svg>
      {hover && <Dica x={hover.x} y={hover.y}><b>{rotulos[hover.i]}</b>{series.map((s, k) => <span key={s.nome} className="block"><span className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: s.cor }} />{s.nome}: {formato(valores[k]?.[hover.i] || 0)}</span>)}</Dica>}
    </div>
  );
}
function barraArredondada(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

// Linha com área suave (uma série), com marcador e valor ao passar o dedo
export function Linha({ rotulos, valores, cor, formato = (n) => String(n), altura = 180, nome }: { rotulos: string[]; valores: number[]; cor: string; formato?: (n: number) => string; altura?: number; nome: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600, H = altura, esq = 40, base = H - 22, topo = 10;
  const min0 = Math.min(...valores), max = Math.max(1, ...valores);
  const p = passo(max - Math.min(0, min0)), teto = Math.ceil(max / p) * p;
  const x = (i: number) => esq + (rotulos.length > 1 ? (i * (W - esq - 10)) / (rotulos.length - 1) : (W - esq) / 2);
  const y = (v: number) => base - (v / teto) * (base - topo);
  const pts = valores.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const id = `ln${nome.replace(/\W/g, "")}`;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={nome}
        onMouseMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - b.left) / b.width) * W; let m = 0; valores.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(m) - px)) m = i; }); setHover(m); }}
        onMouseLeave={() => setHover(null)} onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - b.left) / b.width) * W; let m = 0; valores.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(m) - px)) m = i; }); setHover(m); }}>
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={cor} stopOpacity=".28" /><stop offset="1" stopColor={cor} stopOpacity="0" /></linearGradient></defs>
        {Array.from({ length: Math.round(teto / p) + 1 }).map((_, k) => (
          <g key={k}><line x1={esq} x2={W} y1={y(k * p)} y2={y(k * p)} stroke="currentColor" className="text-linha" strokeWidth={k === 0 ? 1 : 0.5} />
            <text x={esq - 6} y={y(k * p) + 4} textAnchor="end" fontSize="10" fill="currentColor" className="text-suave">{formato(k * p)}</text></g>
        ))}
        {valores.length > 1 && <polygon points={`${x(0)},${base} ${pts} ${x(valores.length - 1)},${base}`} fill={`url(#${id})`} />}
        <polyline points={pts} fill="none" stroke={cor} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={topo} y2={base} stroke="currentColor" className="text-suave" strokeWidth="1" strokeDasharray="3 3" />}
        {valores.map((v, i) => (i === valores.length - 1 || i === hover) && <circle key={i} cx={x(i)} cy={y(v)} r="5" fill={cor} stroke="var(--color-painel)" strokeWidth="2" />)}
        {rotulos.map((r, i) => (rotulos.length <= 12 || i % 2 === 0) && <text key={r} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="currentColor" className="text-suave">{r}</text>)}
      </svg>
      {hover != null && <Dica x={`${(x(hover) / W) * 100}%` as any} y={0}><b>{rotulos[hover]}</b> · {nome}: {formato(valores[hover])}</Dica>}
    </div>
  );
}

// Barras deitadas (ranking de turmas etc.)
export function BarrasDeitadas({ itens, formato = (n) => String(n), max }: { itens: { rotulo: string; valor: number; cor?: string; extra?: string }[]; formato?: (n: number) => string; max?: number }) {
  const teto = max || Math.max(1, ...itens.map((i) => i.valor));
  return (
    <ul className="space-y-2">
      {itens.map((i) => (
        <li key={i.rotulo} title={`${i.rotulo}: ${formato(i.valor)}${i.extra ? ` · ${i.extra}` : ""}`}>
          <div className="flex justify-between gap-2 text-sm"><span className="truncate">{i.rotulo}</span><span className="shrink-0 text-suave">{formato(i.valor)}{i.extra ? ` · ${i.extra}` : ""}</span></div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-painel2"><div className="h-full rounded-full" style={{ width: `${Math.max(2, (i.valor / teto) * 100)}%`, background: i.cor || "var(--cor)" }} /></div>
        </li>
      ))}
    </ul>
  );
}

// Mapa de calor: dia da semana × hora (uma cor só, do claro ao forte)
export function MapaCalor({ celulas, dias, cor }: { celulas: { dow: number; hora: number; media: number; aulas: number }[]; dias: string[]; cor: string }) {
  const [hover, setHover] = useState<any>(null);
  if (!celulas.length) return <p className="text-sm text-suave">Ainda sem aulas nos últimos 90 dias.</p>;
  const horas = Array.from(new Set(celulas.map((c) => c.hora))).sort((a, b) => a - b);
  const max = Math.max(1, ...celulas.map((c) => Number(c.media)));
  const ordemDias = [1, 2, 3, 4, 5, 6, 0].filter((d) => celulas.some((c) => c.dow === d));
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate text-xs" style={{ borderSpacing: 3 }}>
        <thead><tr><th />{horas.map((h) => <th key={h} className="font-normal text-suave">{h}h</th>)}</tr></thead>
        <tbody>
          {ordemDias.map((d) => (
            <tr key={d}>
              <th className="pr-1 text-left font-normal text-suave">{dias[d].slice(0, 3)}</th>
              {horas.map((h) => {
                const c = celulas.find((x) => x.dow === d && x.hora === h);
                const t = c ? Number(c.media) / max : 0;
                return (
                  <td key={h} onMouseEnter={() => setHover(c ? { ...c, d } : null)} onClick={() => setHover(c ? { ...c, d } : null)} className="h-8 min-w-8 rounded-md text-center"
                    style={{ background: c ? `color-mix(in srgb, ${cor} ${Math.round(15 + t * 85)}%, var(--color-painel2))` : "var(--color-painel2)", color: t > 0.55 ? "#fff" : "var(--color-suave)" }}>
                    {c ? Math.round(Number(c.media)) : ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-suave">{hover ? `${dias[hover.d]} às ${hover.hora}h: média de ${hover.media} alunos por aula (${hover.aulas} aulas)` : "Número = média de alunos por aula. Mais forte = mais cheio."}</p>
    </div>
  );
}
