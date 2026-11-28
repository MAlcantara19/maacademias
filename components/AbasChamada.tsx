"use client";
import Link from "next/link";
import { useCtx } from "@/lib/contexto";
import { liberado } from "@/lib/planos";

// Topo das telas de chamada: "Fazer chamada" e "Lista de presença" lado a lado,
// e atalhos para o que é usado de vez em quando (QR Codes, telão, totem, cronômetro).
export function AbasChamada({ atual }: { atual: "chamada" | "lista" }) {
  const ctx = useCtx();
  const base = `/${ctx.academia.slug}/app`;
  const totem = liberado(ctx.academia, "totem") && ctx.academia.modulos?.totem !== false;
  return (
    <div className="nao-imprimir flex flex-wrap items-center gap-2">
      <div className="flex gap-1 rounded-2xl bg-painel p-1" role="tablist">
        {([["chamada", "✅ Fazer chamada", `${base}/chamada`], ["lista", "🧾 Lista de presença", `${base}/lista-presenca`]] as const).map(([k, v, href]) => (
          <Link key={k} href={href} role="tab" aria-selected={atual === k} className="rounded-xl px-3 py-2 text-sm font-semibold"
            style={atual === k ? { background: "var(--cor)", color: "#fff" } : {}}>{v}</Link>
        ))}
      </div>
      <div className="ml-auto flex flex-wrap gap-1 text-sm">
        <Link href={`${base}/qrcodes`} className="rounded-xl px-2 py-1.5 text-suave hover:bg-painel">📱 QR Codes</Link>
        <Link href={`${base}/telao`} className="rounded-xl px-2 py-1.5 text-suave hover:bg-painel">📺 Telão</Link>
        {totem && <Link href={`${base}/totem`} className="rounded-xl px-2 py-1.5 text-suave hover:bg-painel">📟 Totem</Link>}
        <Link href={`${base}/cronometro`} className="rounded-xl px-2 py-1.5 text-suave hover:bg-painel">⏱️ Cronômetro</Link>
      </div>
    </div>
  );
}
