"use client";
import { useState } from "react";
import { FaixaDesenho } from "@/components/FaixaDesenho";
import { comDesfazer } from "@/lib/toast";
import { MODELOS_FAIXAS, PALETA, corPeloNome, estiloDaModalidade, modeloDaArte, type EstiloGrau, type FaixaModelo, type Padrao } from "@/lib/faixasArtes";

const ESTILOS: { id: "" | EstiloGrau; nome: string }[] = [
  { id: "", nome: "Automático (pela arte)" },
  { id: "barra", nome: "Ponteira preta com graus brancos (jiu-jitsu)" },
  { id: "branco", nome: "Graus em listras brancas na ponta (judô)" },
  { id: "colorido", nome: "Graus na cor da próxima faixa (judô)" },
  { id: "prajied", nome: "Prajied, braçadeira (muay thai)" },
  { id: "nenhum", nome: "Sem graus" },
];
const PADROES: { id: "" | Padrao; nome: string }[] = [
  { id: "", nome: "Uma cor só" }, { id: "meio", nome: "Listra no meio" }, { id: "ponta", nome: "Ponta de outra cor" },
  { id: "blocos", nome: "Blocos (coral)" }, { id: "metade", nome: "Metade/metade" },
];

// Faixas da modalidade: modelo pronto de cada arte, cores prontas (ou qualquer cor), ordem e dan por faixa
export function EditorFaixas({ nome, faixas, onFaixas, estilo, onEstilo, grausMax, onGraus, estiloAcademia, onModelo }: {
  nome?: string; faixas: FaixaModelo[]; onFaixas: (l: FaixaModelo[]) => void; estilo: string; onEstilo: (e: string) => void;
  grausMax: number; onGraus: (n: number) => void; estiloAcademia?: string | null; onModelo?: (m: (typeof MODELOS_FAIXAS)[number]) => void;
}) {
  const [aberta, setAberta] = useState<number | null>(null);
  const [modeloId, setModeloId] = useState<string>(() => modeloDaArte(nome)?.id || "");
  const modelo = MODELOS_FAIXAS.find((m) => m.id === modeloId);
  const sugestao = modeloDaArte(nome);
  const estiloVisto = (estilo || estiloDaModalidade({ nome, estilo_grau: null }, estiloAcademia)) as EstiloGrau;

  function aplicar(id: string) {
    const m = MODELOS_FAIXAS.find((x) => x.id === id);
    if (!m) return;
    const antes = { faixas, estilo, grausMax };
    setModeloId(id);
    onFaixas(m.faixas.map((x) => ({ ...x })));
    onEstilo(m.estilo); onGraus(m.graus); onModelo?.(m);
    if (faixas.some((x) => x.nome.trim())) comDesfazer(`Faixas do modelo “${m.nome}” aplicadas.`, () => null, { aoDesfazer: () => { onFaixas(antes.faixas); onEstilo(antes.estilo); onGraus(antes.grausMax); }, segundos: 8 });
  }
  const muda = (i: number, x: Partial<FaixaModelo>) => onFaixas(faixas.map((f, k) => (k === i ? { ...f, ...x } : f)));
  const mover = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= faixas.length) return; const l = [...faixas]; [l[i], l[j]] = [l[j], l[i]]; onFaixas(l); setAberta(null); };
  // faixas do modelo que a academia tirou (ex.: cinza do judô): volta no lugar certo
  const faltando = (modelo?.faixas || []).filter((m) => !faixas.some((f) => f.nome.trim().toLowerCase() === m.nome.toLowerCase()));
  function devolver(m: FaixaModelo) {
    const ordem = modelo!.faixas.map((x) => x.nome.toLowerCase());
    const pos = ordem.indexOf(m.nome.toLowerCase());
    let i = faixas.findIndex((f) => { const p = ordem.indexOf(f.nome.trim().toLowerCase()); return p > pos; });
    if (i < 0) i = faixas.length;
    onFaixas([...faixas.slice(0, i), { ...m }, ...faixas.slice(i)]);
  }

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-painel2 p-3">
        <p className="rotulo">Faixas prontas da arte</p>
        <div className="flex flex-wrap gap-2">
          {MODELOS_FAIXAS.map((m) => (
            <button key={m.id} type="button" onClick={() => aplicar(m.id)} className="rounded-xl border-2 px-3 py-1.5 text-sm font-semibold"
              style={{ borderColor: modeloId === m.id ? "var(--cor)" : "var(--color-linha)", background: modeloId === m.id ? "color-mix(in srgb, var(--cor) 18%, transparent)" : undefined }}>
              {m.icone} {m.nome}{sugestao?.id === m.id && modeloId !== m.id ? " · sugerido" : ""}
            </button>
          ))}
        </div>
        {modelo && <p className="mt-2 text-xs text-suave">{modelo.nota}</p>}
        {!modelo && sugestao && <p className="mt-2 text-xs text-suave">Dica: para {nome}, toque em “{sugestao.nome}” e as faixas já vêm prontas, com as cores certas.</p>}
      </div>

      {!faixas.length && (
        <div className="rounded-2xl border border-dashed border-linha p-4 text-center">
          <p className="text-3xl" aria-hidden>🥊</p>
          <p className="font-semibold">Modalidade sem faixa</p>
          <p className="text-sm text-suave">Os alunos aparecem sem faixa e sem graus (bom para boxe, MMA, funcional…). Se quiser faixas, escolha um modelo acima ou toque em “+ Faixa”.</p>
        </div>
      )}
      {faixas.length > 0 && <>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm"><span className="rotulo">Como os graus aparecem</span>
          <select className="campo" value={estilo || ""} onChange={(e) => onEstilo(e.target.value)}>
            {ESTILOS.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </label>
        <label className="text-sm"><span className="rotulo">Graus por faixa</span>
          <select className="campo" value={grausMax} onChange={(e) => onGraus(Number(e.target.value))}>
            {[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n === 0 ? "Não usa graus" : `Até ${n}`}</option>)}
          </select>
        </label>
      </div>

      </>}
      {faixas.length > 0 && <p className="rotulo">Faixas, em ordem (a cor vira a moldura da foto do aluno)</p>}
      <ol className="space-y-2">
        {faixas.map((fx, i) => {
          const naPaleta = PALETA.find((p) => p.cor.toLowerCase() === (fx.cor || "").toLowerCase());
          return (
            <li key={i} className="rounded-2xl border border-linha bg-painel p-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex flex-col">
                  <button type="button" className="px-1 text-suave disabled:opacity-30" disabled={i === 0} onClick={() => mover(i, -1)} aria-label="Subir">▲</button>
                  <button type="button" className="px-1 text-suave disabled:opacity-30" disabled={i === faixas.length - 1} onClick={() => mover(i, 1)} aria-label="Descer">▼</button>
                </span>
                <input className="campo min-w-0 flex-1 basis-40" value={fx.nome} placeholder="Nome da faixa"
                  onChange={(e) => { const c = corPeloNome(e.target.value); muda(i, { nome: e.target.value, ...(c && !fx.cor2 ? { cor: c } : {}) }); }} />
                <select className="campo w-36" value={naPaleta ? naPaleta.cor : "outra"} aria-label="Cor"
                  onChange={(e) => e.target.value !== "outra" && muda(i, { cor: e.target.value })}>
                  {PALETA.map((p) => <option key={p.cor} value={p.cor}>{p.nome}</option>)}
                  <option value="outra">Outra cor…</option>
                </select>
                <input type="color" className="h-11 w-12 shrink-0 rounded-lg" value={fx.cor || "#888888"} onChange={(e) => muda(i, { cor: e.target.value })} aria-label="Cor exata (RGB)" title="Escolher qualquer cor" />
                <FaixaDesenho cor={fx.cor} cor2={fx.cor2 || ""} padrao={fx.padrao} estilo={estiloVisto} graus={fx.dan ? 0 : Math.min(2, grausMax)} largura={92} titulo={fx.nome} faixa={fx.nome} />
                <button type="button" className="rounded-lg px-2 py-1 text-sm text-suave" onClick={() => setAberta(aberta === i ? null : i)} aria-expanded={aberta === i}>⚙️</button>
                <button type="button" className="px-1 text-suave" onClick={() => onFaixas(faixas.filter((_, k) => k !== i))} aria-label="Remover">✕</button>
              </div>
              <div className="mt-1 flex flex-wrap gap-1 pl-8 text-[11px] text-suave">
                {fx.cor2 && fx.padrao && <span className="chip">{PADROES.find((p) => p.id === fx.padrao)?.nome}</span>}
                {fx.dan && <span className="chip">{fx.dan[0]}º ao {fx.dan[1]}º {fx.palavra || "dan"}</span>}
                {typeof fx.graus === "number" && <span className="chip">até {fx.graus} graus</span>}
                {fx.opcional && <span className="chip">opcional</span>}
              </div>
              {aberta === i && (
                <div className="mt-2 grid gap-2 rounded-xl bg-painel2 p-3 text-sm sm:grid-cols-2">
                  <label><span className="rotulo">Segunda cor</span>
                    <span className="flex gap-2">
                      <select className="campo" value={fx.padrao || ""} onChange={(e) => muda(i, { padrao: (e.target.value || undefined) as Padrao | undefined, cor2: e.target.value ? fx.cor2 || "#111111" : undefined })}>
                        {PADROES.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                      </select>
                      {fx.padrao && <input type="color" className="h-11 w-12 shrink-0 rounded-lg" value={fx.cor2 || "#111111"} onChange={(e) => muda(i, { cor2: e.target.value })} aria-label="Segunda cor" />}
                    </span>
                  </label>
                  <label><span className="rotulo">Conta dan? (faixa preta, coral, vermelha)</span>
                    <span className="flex items-center gap-1">
                      <input type="checkbox" checked={!!fx.dan} onChange={(e) => muda(i, { dan: e.target.checked ? [1, 5] : undefined })} />
                      {fx.dan && <>
                        <input className="campo w-16" type="number" min={0} max={10} value={fx.dan[0]} onChange={(e) => muda(i, { dan: [Number(e.target.value), fx.dan![1]] })} aria-label="Do dan" />
                        <span>ao</span>
                        <input className="campo w-16" type="number" min={0} max={10} value={fx.dan[1]} onChange={(e) => muda(i, { dan: [fx.dan![0], Number(e.target.value)] })} aria-label="Até o dan" />
                        <select className="campo w-24" value={fx.palavra || "dan"} onChange={(e) => muda(i, { palavra: e.target.value as any })}><option value="dan">dan</option><option value="grau">grau</option></select>
                      </>}
                    </span>
                  </label>
                  {!fx.dan && <label><span className="rotulo">Graus desta faixa</span>
                    <select className="campo" value={typeof fx.graus === "number" ? fx.graus : ""} onChange={(e) => muda(i, { graus: e.target.value === "" ? undefined : Number(e.target.value) })}>
                      <option value="">Igual às outras ({grausMax})</option>
                      {[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n === 0 ? "Sem graus" : `Até ${n}`}</option>)}
                    </select>
                  </label>}
                  <label className="flex items-center gap-2 self-end"><input type="checkbox" checked={!!fx.opcional} onChange={(e) => muda(i, { opcional: e.target.checked || undefined })} /> Faixa opcional (nem todo aluno passa por ela)</label>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-sec text-sm" onClick={() => onFaixas([...faixas, { nome: "", cor: "#888888" }])}>+ Faixa</button>
        {faixas.length > 0 && modeloId !== "sem" && <button type="button" className="btn-sec text-sm" onClick={() => aplicar("sem")}>🚫 Esta modalidade não tem faixa</button>}
        {faltando.map((m) => <button key={m.nome} type="button" className="chip text-sm" onClick={() => devolver(m)}>+ {m.nome}{m.opcional ? " (opcional)" : ""}</button>)}
      </div>
    </div>
  );
}
