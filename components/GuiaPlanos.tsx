"use client";
import { EXTRAS_MASTER, PLANOS, RECURSOS, grupoRecurso, precoBR } from "@/lib/planos";

// Master: o que vem em cada plano, para olhar na hora de escolher.
// Básico e Completo saem da mesma lista da página de planos; os extras, das chavinhas.
export function GuiaPlanos({ aberto = false }: { aberto?: boolean }) {
  const extras = RECURSOS.filter((r) => grupoRecurso(r.id) === "extra").map((r) => r.nome.replace(/^🧪\s*/, "🧪 "));
  return (
    <details className="rounded-xl bg-painel2 p-3 text-sm" open={aberto}>
      <summary className="cursor-pointer font-semibold">📋 O que vem em cada plano</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {PLANOS.map((p) => (
          <div key={p.id} className="rounded-lg bg-painel p-3">
            <p className="font-bold">{p.nome} <span className="numero font-normal text-suave">· R$ {precoBR(p.preco)}/mês</span></p>
            <p className="mb-1 text-xs text-suave">{p.frase}</p>
            <ul className="list-disc space-y-0.5 pl-4 text-xs">{p.itens.map((i) => <li key={i}>{i}</li>)}</ul>
          </div>
        ))}
        <div className="rounded-lg bg-painel p-3">
          <p className="font-bold">Extras <span className="font-normal text-suave">· só você liga</span></p>
          <p className="mb-1 text-xs text-suave">Ficam desligados em qualquer plano. Ligue academia por academia em Recursos.</p>
          <ul className="list-disc space-y-0.5 pl-4 text-xs">{[...extras, ...EXTRAS_MASTER].map((i) => <li key={i}>{i}</li>)}</ul>
        </div>
      </div>
      <p className="mt-2 text-xs text-suave">Projeto social: o Básico sem custo. Qualquer recurso pode ser ligado ou desligado à parte nas chavinhas, por cima do plano.</p>
    </details>
  );
}
