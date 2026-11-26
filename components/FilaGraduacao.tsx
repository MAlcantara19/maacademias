"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";

// Quanto falta (0 a 100%): vale o que estiver mais longe, aulas ou tempo
export function pctFaixa(p: any) {
  const a = p.min_aulas ? Math.min(1, p.aulas_na_faixa / p.min_aulas) : 1;
  const m = p.min_meses ? Math.min(1, p.meses_na_faixa / p.min_meses) : 1;
  return Math.round(Math.min(a, m) * 100);
}
function falta(p: any) {
  const partes = [p.faltam_aulas > 0 && `${p.faltam_aulas} aula${p.faltam_aulas > 1 ? "s" : ""}`, p.faltam_meses > 0 && `${p.faltam_meses} ${p.faltam_meses > 1 ? "meses" : "mês"}`].filter(Boolean);
  return partes.length ? `Faltam ${partes.join(" e ")}` : "Pronto para o exame! 🎉";
}

// Aluno/responsável: barra até a próxima faixa
export function ProximaFaixa({ membroIds, titulo = true }: { membroIds: string[]; titulo?: boolean }) {
  const [l, setL] = useState<any[]>([]);
  useEffect(() => {
    if (!membroIds.length) return;
    supabaseNavegador().from("progresso_graduacao").select("*").in("membro_id", membroIds).then(({ data }) => setL(data || []));
  }, [membroIds.join(",")]); // eslint-disable-line
  if (!l.length) return null;
  return (
    <section className="space-y-3 rounded-2xl bg-painel p-4">
      {titulo && <h2 className="text-2xl font-bold">🎯 Próxima faixa</h2>}
      {l.map((p) => {
        const pct = pctFaixa(p);
        return (
          <div key={p.membro_id + p.modalidade_id}>
            <p className="text-sm">{membroIds.length > 1 ? <b>{p.apelido || p.nome} · </b> : null}{p.modalidade}: {p.faixa} → <b>{p.proxima_faixa}</b></p>
            <div className="mt-1 h-3 overflow-hidden rounded-full bg-painel2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "var(--cor)" }} />
            </div>
            <p className="mt-1 text-xs text-suave">{falta(p)} · {p.aulas_na_faixa} de {p.min_aulas} aulas · {p.meses_na_faixa} de {p.min_meses} meses{p.idade_minima ? ` · idade mínima ${p.idade_minima} anos` : ""}</p>
          </div>
        );
      })}
      <p className="text-xs text-suave">A graduação depende também da avaliação do professor.</p>
    </section>
  );
}

// Equipe: quem está quase lá (75% ou mais, ainda não pronto)
export function QuaseProntos({ academiaId, base }: { academiaId: string; base: string }) {
  const [l, setL] = useState<any[]>([]);
  useEffect(() => {
    supabaseNavegador().from("progresso_graduacao").select("*").eq("academia_id", academiaId)
      .then(({ data }) => setL((data || []).map((p: any) => ({ ...p, pct: pctFaixa(p) })).filter((p: any) => p.pct >= 75 && p.pct < 100).sort((a: any, b: any) => b.pct - a.pct).slice(0, 8)));
  }, [academiaId]);
  if (!l.length) return null;
  return (
    <section className="rounded-2xl bg-painel p-4">
      <h2 className="mb-2 text-2xl font-bold">🎯 Quase prontos para graduar</h2>
      <ul className="space-y-2">
        {l.map((p) => (
          <li key={p.membro_id + p.modalidade_id}>
            <Link href={`${base}/alunos/${p.membro_id}`} className="block">
              <p className="text-sm"><b>{p.apelido || p.nome}</b> · {p.modalidade}: {p.faixa} → {p.proxima_faixa} <span className="text-suave">({p.pct}%)</span></p>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-painel2"><div className="h-full rounded-full" style={{ width: `${p.pct}%`, background: "var(--cor)" }} /></div>
              <p className="text-xs text-suave">{falta(p)}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
