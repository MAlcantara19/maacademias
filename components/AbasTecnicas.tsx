"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCtx } from "@/lib/contexto";

// Menu próprio da área de técnicas: tudo que é estudo do tatame num lugar só
export function AbasTecnicas() {
  const ctx = useCtx();
  const path = usePathname();
  const base = `/${ctx.academia.slug}/app`;
  const abas: [string, string][] = [
    [`${base}/tecnicas`, "🥋 Técnicas"],
    [`${base}/tecnicas/roleta`, "🎯 Roleta"],
    [`${base}/tecnicas/vocabulario`, "📖 Palavras"],
    [`${base}/estudar`, "🧠 Estudar"],
    ...(ctx.equipe ? [[`${base}/tecnicas/exame`, "📝 Exame de faixa"] as [string, string], [`${base}/exame-lote`, "🎓 Exame em lote"] as [string, string]] : []),
  ];
  const ativa = (h: string) => (h.endsWith("/tecnicas") ? path === h : path.startsWith(h));
  return (
    <nav className="nao-imprimir -mx-4 flex gap-1 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0" aria-label="Área de técnicas">
      {abas.map(([h, r]) => (
        <Link key={h} href={h} className="shrink-0 rounded-xl px-3 py-2 text-sm font-semibold"
          style={ativa(h) ? { background: "var(--cor)", color: "#fff" } : { background: "var(--color-painel)" }}>{r}</Link>
      ))}
    </nav>
  );
}
