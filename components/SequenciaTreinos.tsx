"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";

type Seq = { meta: number; semana: number; fechadas: number; sequencia: number; recorde: number; em_risco: boolean; semanas: number[]; total_ano: number; conquistas: { codigo: string; titulo: string; icone: string | null }[] };

// Início do aluno: 🔥 semanas seguidas batendo a meta de treinos, a semana atual,
// as últimas 12 semanas e as conquistas. (Desliga em Personalizar → Funções ligadas.)
export function SequenciaTreinos({ membroId, nome, base }: { membroId: string; nome?: string | null; base: string }) {
  const [s, setS] = useState<Seq | null>(null);
  useEffect(() => {
    supabaseNavegador().rpc("sequencia_treinos", { p_membro: membroId }).then(({ data, error }: any) => { if (!error && data) setS(data); }, () => {});
  }, [membroId]);
  if (!s) return null;

  const falta = Math.max(0, s.meta - s.semana);
  const bateu = s.semana >= s.meta;
  const maior = Math.max(s.meta, ...s.semanas, 1);
  const fogo = s.sequencia >= 1;
  return (
    <section className="overflow-hidden rounded-2xl bg-painel">
      <div className="flex items-center gap-4 p-4" style={fogo ? { background: "linear-gradient(120deg, color-mix(in srgb, #f97316 22%, transparent), transparent 70%)" } : undefined}>
        <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl" style={{ background: fogo ? "linear-gradient(160deg, #fb923c, #dc2626)" : "var(--color-painel2)" }}>
          <span className={`text-3xl leading-none ${fogo ? "chama" : "grayscale"}`} aria-hidden>🔥</span>
          <span className={`numero text-2xl font-extrabold leading-none ${fogo ? "text-white" : ""}`}>{s.sequencia}</span>
        </div>
        <div className="min-w-0 flex-1">
          {nome && <p className="text-xs font-semibold uppercase tracking-wide text-suave">{nome}</p>}
          <p className="text-xl font-extrabold leading-tight">
            {s.sequencia >= 2 ? `${s.sequencia} semanas seguidas!` : s.sequencia === 1 ? "1 semana batendo a meta" : "Comece sua sequência"}
          </p>
          <p className="text-sm text-suave">
            {bateu ? `Meta da semana batida (${s.semana}/${s.meta}) ✓` : `Esta semana: ${s.semana} de ${s.meta} treino${s.meta > 1 ? "s" : ""}`}
            {s.recorde > s.sequencia ? ` · recorde: ${s.recorde}` : s.recorde >= 2 ? " · é o seu recorde! 🏆" : ""}
          </p>
          {s.em_risco && <p className="mt-1 text-sm font-semibold text-alerta">Falta{falta > 1 ? "m" : ""} {falta} treino{falta > 1 ? "s" : ""} para manter a sequência de {s.fechadas}!</p>}
        </div>
      </div>
      <div className="px-4 pb-3">
        {/* treinos desta semana: um círculo por treino da meta */}
        <div className="flex items-center gap-1.5" aria-label={`Esta semana: ${s.semana} de ${s.meta} treinos`}>
          {Array.from({ length: s.meta }).map((_, i) => (
            <span key={i} className="h-3 flex-1 rounded-full" style={{ background: i < s.semana ? "var(--color-ok)" : "var(--color-painel2)" }} />
          ))}
          {s.semana > s.meta && <span className="numero text-xs font-bold" style={{ color: "var(--color-ok)" }}>+{s.semana - s.meta}</span>}
        </div>
        {/* últimas 12 semanas */}
        <div className="mt-3 flex h-10 items-end gap-1" role="img" aria-label={`Treinos nas últimas 12 semanas: ${s.semanas.join(", ")}. Meta: ${s.meta} por semana.`}>
          {s.semanas.map((n, i) => (
            <span key={i} title={`${i === s.semanas.length - 1 ? "esta semana" : `há ${s.semanas.length - 1 - i} semana(s)`}: ${n} treino(s)`}
              className="flex-1 rounded-t" style={{ height: `${Math.max(8, (n / maior) * 100)}%`, background: n >= s.meta ? "#f97316" : "var(--color-linha)", opacity: i === s.semanas.length - 1 && !bateu ? 0.6 : 1 }} />
          ))}
        </div>
        <p className="mt-1 flex justify-between text-[11px] text-suave"><span>12 semanas atrás</span><span>{s.total_ano} treinos no último ano</span><span>agora</span></p>
      </div>
      {s.conquistas.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto border-t border-linha px-4 py-3">
          {s.conquistas.slice(0, 8).map((c) => (
            <span key={c.codigo} className="chip shrink-0 gap-1 text-xs" title={c.titulo}><span aria-hidden>{c.icone || "🏅"}</span>{c.titulo}</span>
          ))}
          <Link href={`${base}/alunos/${membroId}`} className="shrink-0 text-xs text-suave underline">ver todas</Link>
        </div>
      )}
    </section>
  );
}
