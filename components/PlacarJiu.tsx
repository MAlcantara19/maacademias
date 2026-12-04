"use client";
import { useEffect, useRef, useState } from "react";
import { Tatame } from "@/components/Tatame";
import { falarPt } from "@/lib/falaPt";

// Placar de jiu-jitsu (regras de pontuação no estilo IBJJF):
// 2 = queda, raspagem ou joelho na barriga · 3 = passagem de guarda · 4 = montada ou pegada pelas costas
// Vantagem e punição contam no desempate: pontos → vantagens → menos punições.
type Atleta = { nome: string; pontos: number; vant: number; pun: number };
type Lance = { quem: 0 | 1; campo: "pontos" | "vant" | "pun"; valor: number };

const TEMPOS = [
  { r: "Kids", s: 180 }, { r: "Juvenil", s: 240 }, { r: "Branca", s: 300 }, { r: "Azul", s: 360 },
  { r: "Roxa", s: 420 }, { r: "Marrom", s: 480 }, { r: "Preta", s: 600 }, { r: "Master", s: 300 },
];
const BOTOES: { rot: string; dica: string; campo: Lance["campo"]; valor: number }[] = [
  { rot: "+2", dica: "Queda, raspagem ou joelho na barriga", campo: "pontos", valor: 2 },
  { rot: "+3", dica: "Passagem de guarda", campo: "pontos", valor: 3 },
  { rot: "+4", dica: "Montada ou pegada pelas costas", campo: "pontos", valor: 4 },
  { rot: "V", dica: "Vantagem", campo: "vant", valor: 1 },
  { rot: "P", dica: "Punição", campo: "pun", valor: 1 },
];
const CORES = ["#16a34a", "#e5e7eb"]; // verde × branco (como no placar de campeonato)

export function PlacarJiu({ voz = true }: { voz?: boolean }) {
  const novo = (nome: string): Atleta => ({ nome, pontos: 0, vant: 0, pun: 0 });
  const [a, setA] = useState<Atleta[]>([novo("Atleta 1"), novo("Atleta 2")]);
  const [hist, setHist] = useState<Lance[]>([]);
  const [total, setTotal] = useState(300);
  const [resta, setResta] = useState(300);
  const [correndo, setCorrendo] = useState(false);
  const [fim, setFim] = useState<null | { vencedor: 0 | 1 | null; como: string }>(null);
  const [tela, setTela] = useState(false);
  const [cat, setCat] = useState("Branca");
  const audio = useRef<AudioContext | null>(null);

  function bipe(freq = 880, dur = 0.3, vezes = 1) {
    try {
      const ac = (audio.current ||= new AudioContext());
      for (let i = 0; i < vezes; i++) {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = freq; o.connect(g); g.connect(ac.destination);
        const t = ac.currentTime + i * (dur + 0.12);
        g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        o.start(t); o.stop(t + dur);
      }
    } catch { /* */ }
  }

  useEffect(() => {
    if (!correndo) return;
    const t = setInterval(() => setResta((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [correndo]);
  useEffect(() => {
    if (!correndo) return;
    if (resta > 0 && resta <= 3) bipe(660, 0.12);
    if (resta <= 0) { setCorrendo(false); bipe(400, 0.5, 3); if (voz) falarPt("Tempo! Fim da luta."); decidir(); }
  }, [resta]); // eslint-disable-line

  function decidir(finalizou?: 0 | 1) {
    if (finalizou !== undefined) { setCorrendo(false); setFim({ vencedor: finalizou, como: "por finalização" }); if (voz) falarPt("Finalização!"); return; }
    const [x, y] = a;
    const v = x.pontos !== y.pontos ? (x.pontos > y.pontos ? 0 : 1)
      : x.vant !== y.vant ? (x.vant > y.vant ? 0 : 1)
      : x.pun !== y.pun ? (x.pun < y.pun ? 0 : 1) : null;
    const como = x.pontos !== y.pontos ? "por pontos" : x.vant !== y.vant ? "nas vantagens" : x.pun !== y.pun ? "por menos punições" : "empate: decisão do árbitro";
    setFim({ vencedor: v, como });
  }

  function lance(quem: 0 | 1, campo: Lance["campo"], valor: number) {
    if (fim) return;
    setA((l) => l.map((x, i) => (i === quem ? { ...x, [campo]: Math.max(0, x[campo] + valor) } : x)));
    setHist((h) => [...h, { quem, campo, valor }]);
  }
  function desfazer() {
    const u = hist[hist.length - 1];
    if (!u) return;
    setA((l) => l.map((x, i) => (i === u.quem ? { ...x, [u.campo]: Math.max(0, x[u.campo] - u.valor) } : x)));
    setHist((h) => h.slice(0, -1));
    setFim(null);
  }
  function zerar(seg = total) {
    setA((l) => l.map((x) => novo(x.nome))); setHist([]); setFim(null); setCorrendo(false); setTotal(seg); setResta(seg);
  }
  function iniciar() {
    if (fim) return;
    if (!correndo && resta === total && voz) falarPt("Combate!");
    setCorrendo(!correndo);
  }

  const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

  const placar = (
    <div className="w-full max-w-4xl space-y-3">
      {a.map((x, i) => {
        const q = i as 0 | 1;
        const venceu = fim?.vencedor === q;
        return (
          <div key={i} className="overflow-hidden rounded-3xl bg-black text-white shadow-xl" style={{ outline: venceu ? "4px solid #facc15" : undefined }}>
            <div className="flex items-stretch">
              <div className="w-3 shrink-0" style={{ background: CORES[i] }} />
              <div className="flex min-w-0 flex-1 flex-col justify-center gap-2 p-3 sm:p-4">
                <input className="w-full bg-transparent text-xl font-bold outline-none sm:text-2xl" value={x.nome} aria-label={`Nome do atleta ${i + 1}`}
                  onChange={(e) => setA((l) => l.map((y, k) => (k === i ? { ...y, nome: e.target.value } : y)))} />
                <div className="flex flex-wrap gap-1.5">
                  {BOTOES.map((b) => (
                    <button key={b.rot} title={b.dica} aria-label={`${b.dica} para ${x.nome}`} onClick={() => lance(q, b.campo, b.valor)} disabled={!!fim}
                      className="min-w-12 rounded-xl px-3 py-2 text-lg font-extrabold transition active:scale-95"
                      style={{ background: b.campo === "pontos" ? "#ffffff22" : b.campo === "vant" ? "#facc1533" : "#ef444433", color: b.campo === "vant" ? "#fde047" : b.campo === "pun" ? "#fca5a5" : "#fff" }}>{b.rot}</button>
                  ))}
                  <button className="rounded-xl px-3 py-2 text-sm font-semibold" style={{ background: "#ffffff14" }} onClick={() => decidir(q)} disabled={!!fim}>🏳️ Finalizou</button>
                </div>
              </div>
              <div className="flex items-center gap-3 pr-4">
                <div className="text-center"><p className="text-xs uppercase text-yellow-300">Vant.</p><p className="numero text-3xl font-bold text-yellow-300">{x.vant}</p></div>
                <div className="text-center"><p className="text-xs uppercase text-red-300">Pun.</p><p className="numero text-3xl font-bold text-red-300">{x.pun}</p></div>
                <p className="numero w-24 text-right text-7xl font-extrabold leading-none sm:w-32 sm:text-8xl">{x.pontos}</p>
              </div>
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center justify-center gap-3 rounded-3xl bg-black p-3 text-white">
        <p className="numero font-mono text-6xl font-bold sm:text-7xl" style={{ color: resta <= 30 && resta > 0 ? "#facc15" : resta <= 0 ? "#ef4444" : "#fff" }}>{mmss(resta)}</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn px-6 py-3 text-lg" onClick={iniciar} disabled={!!fim}>{correndo ? "⏸ Pausar" : resta === total ? "▶ Combate" : "▶ Continuar"}</button>
          <button className="btn-sec px-4 py-3" onClick={desfazer} disabled={!hist.length}>↩️ Desfazer</button>
          {!tela && <button className="btn-sec px-4 py-3" onClick={() => setTela(true)}>⛶ Tela cheia</button>}
          <button className="btn-sec px-4 py-3" onClick={() => zerar()}>⟲ Nova luta</button>
        </div>
      </div>
      {fim && (
        <p className="rounded-2xl bg-painel p-4 text-center text-xl font-bold" role="status">
          {fim.vencedor === null ? "🤝 Empate: decisão do árbitro" : `🏆 ${a[fim.vencedor].nome} venceu ${fim.como}`}
          <button className="ml-3 text-sm font-normal underline" onClick={() => setFim(null)}>continuar a luta</button>
        </p>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {!correndo && resta === total && !fim && (
        <div className="space-y-2 rounded-2xl bg-painel p-4">
          <p className="font-semibold">Tempo de luta</p>
          <div className="flex flex-wrap gap-2">
            {TEMPOS.map((t) => (
              <button key={t.r} className="chip py-2" onClick={() => { setCat(t.r); zerar(t.s); }} style={cat === t.r ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : undefined}>{t.r} · {mmss(t.s)}</button>
            ))}
          </div>
          <p className="text-xs text-suave">+2 queda, raspagem ou joelho na barriga · +3 passagem de guarda · +4 montada ou costas · V vantagem · P punição. Empate em pontos: vence quem tem mais vantagens, depois quem tem menos punições.</p>
        </div>
      )}
      <Tatame ativo={tela} onSair={() => setTela(false)}>{placar}</Tatame>
    </div>
  );
}
