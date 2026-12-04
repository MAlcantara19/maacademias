import Link from "next/link";
import { NOVIDADES } from "@/lib/novidades";

export const metadata = { title: "Novidades — MA Academias", description: "O que mudou no app das academias, versão por versão." };

const dataBR = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });

// Um ícone para cada item, pelo assunto (para ler batendo o olho, sem parede de texto)
const ICONES: [RegExp, string][] = [
  [/pix|mensalidade|cobr|pagamento|dinheiro|repasse/i, "💳"], [/lembrete|notifica|aviso|celular/i, "🔔"], [/whatsapp/i, "💬"],
  [/google|login|senha|conta|entrar/i, "🔑"], [/faixa|gradua|exame/i, "🥋"], [/turma|horário|aula/i, "🗓️"], [/maps|local/i, "📍"],
  [/cronômetro|placar/i, "⏱️"], [/foto|feed|galeria/i, "📸"], [/campeonato|medalha|luta/i, "🏆"], [/sequência|🔥|meta|treinos/i, "🔥"],
  [/técnica|estudar|programa|vídeo/i, "📚"], [/excluir|apagar/i, "🗑️"], [/cadastro|aluno|professor|equipe/i, "👥"], [/backup|relatório|painel|gráfico/i, "📊"],
  [/loja/i, "🛍️"], [/cor|visual|menu|tela/i, "🎨"],
];
const iconeDe = (t: string) => ICONES.find(([r]) => r.test(t))?.[1] || "✨";
const CORES = ["#7c3aed", "#0ea5e9", "#16a34a", "#f97316", "#e11d48", "#0891b2"];

// Histórico de atualizações para mostrar às academias
export default function Novidades() {
  const [primeira, ...resto] = NOVIDADES;
  const cartao = (n: (typeof NOVIDADES)[number], i: number, grande = false) => {
    const cor = n.cor || CORES[i % CORES.length];
    const vis = grande ? n.itens : n.itens.slice(0, 4);
    return (
      <article key={n.data + n.titulo} className="overflow-hidden rounded-3xl bg-painel shadow-sm">
        <header className="flex items-center gap-4 p-5 text-white" style={{ background: `linear-gradient(135deg, ${cor}, color-mix(in srgb, ${cor} 45%, #0b1020))` }}>
          <span className={grande ? "text-6xl" : "text-4xl"} aria-hidden>{n.icone || iconeDe(n.titulo + " " + n.itens.join(" "))}</span>
          <div className="min-w-0">
            <p className="text-sm opacity-90">{dataBR(n.data)}{grande ? " · mais recente" : ""}</p>
            <h2 className={`${grande ? "text-3xl" : "text-xl"} font-extrabold leading-tight`}>{n.titulo}</h2>
          </div>
        </header>
        <ul className={`grid gap-2 p-4 ${grande ? "sm:grid-cols-2" : ""}`}>
          {vis.map((x) => (
            <li key={x} className="flex items-start gap-3 rounded-2xl bg-painel2 p-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xl" style={{ background: `color-mix(in srgb, ${cor} 22%, transparent)` }} aria-hidden>{iconeDe(x)}</span>
              <span className="text-sm leading-snug">{x}</span>
            </li>
          ))}
        </ul>
        {!grande && n.itens.length > vis.length && (
          <details className="px-4 pb-4">
            <summary className="cursor-pointer text-sm font-semibold" style={{ color: cor }}>Ver mais {n.itens.length - vis.length}</summary>
            <ul className="mt-2 grid gap-2">
              {n.itens.slice(4).map((x) => <li key={x} className="flex gap-2 text-sm"><span aria-hidden>{iconeDe(x)}</span><span>{x}</span></li>)}
            </ul>
          </details>
        )}
      </article>
    );
  };
  return (
    <main className="mx-auto max-w-4xl px-5 pb-16 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <Link href="/" className="text-sm text-suave">← MA Academias</Link>
      <h1 className="mt-4 text-5xl font-extrabold">🆕 Novidades</h1>
      <p className="mt-2 text-suave">O que chegou no app. As academias recebem as melhorias sozinhas, sem instalar nada.</p>
      {primeira && <div className="mt-6">{cartao(primeira, 0, true)}</div>}
      <div className="mt-6 grid gap-4 md:grid-cols-2">{resto.map((n, i) => cartao(n, i + 1))}</div>
    </main>
  );
}
