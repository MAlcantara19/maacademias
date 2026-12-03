import { notFound } from "next/navigation";
import { CONTAS_DEV } from "@/lib/contasDev";

export const dynamic = "force-dynamic";
export const metadata = { title: "Teste local", robots: { index: false, follow: false } };

const PILOTOS = [
  { slug: "piloto-completo", nome: "Piloto completo (tudo ligado)" },
  { slug: "piloto-base", nome: "Piloto base" },
];

// Atalho de teste local: entra como admin, professor, aluno ou responsável das academias piloto.
// Só existe com "npm run dev" (em produção é 404).
export default function Dev() {
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL) notFound();
  const temChave = !!process.env.SUPABASE_SECRET_KEY;
  return (
    <main className="mx-auto max-w-3xl space-y-5 p-6">
      <div>
        <h1 className="text-4xl font-extrabold">🧪 Teste local</h1>
        <p className="text-suave">Entre com um toque nas contas de teste das academias piloto (e-mails @example.com, sem senha).</p>
      </div>
      {!temChave && (
        <p className="rounded-2xl border-2 border-alerta/60 bg-painel p-4 text-sm">
          ⚠️ Falta a <b>SUPABASE_SECRET_KEY</b> no arquivo <code>.env.local</code> (a mesma que está na Vercel). Coloque e reinicie o <code>npm run dev</code>.
        </p>
      )}
      {PILOTOS.map((p) => (
        <section key={p.slug} className="space-y-2 rounded-2xl bg-painel p-4">
          <h2 className="text-xl font-bold">{p.nome}</h2>
          <div className="flex flex-wrap gap-2">
            {Object.entries(CONTAS_DEV).map(([id, c]) => (
              <a key={id} className="btn-sec text-sm" href={`/api/dev/entrar?como=${id}&slug=${p.slug}`}>{c.rotulo}</a>
            ))}
          </div>
        </section>
      ))}
      <p className="text-sm text-suave">
        Teste automático das telas logadas (com o <code>npm run dev</code> rodando em outro terminal): <code>npm run testar:telas</code>.
        Se as pilotos sumirem, rode de novo o <code>supabase/piloto-academias.sql</code> ou use “Reiniciar pilotos” no painel master.
      </p>
    </main>
  );
}
