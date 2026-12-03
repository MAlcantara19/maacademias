import Link from "next/link";

// Tela vazia com desenho e o próximo passo ("Cadastrar o primeiro aluno"), em vez de "Nenhum aluno ainda"
type Acao = { rotulo: string; href?: string; onClick?: () => void };
export function Vazio({ icone = "🥋", titulo, texto, acao, acao2, compacto = false }: { icone?: string; titulo: string; texto?: string; acao?: Acao; acao2?: Acao; compacto?: boolean }) {
  const Botao = ({ a, sec }: { a: Acao; sec?: boolean }) => a.href
    ? <Link href={a.href} className={sec ? "btn-sec" : "btn"}>{a.rotulo}</Link>
    : <button className={sec ? "btn-sec" : "btn"} onClick={a.onClick}>{a.rotulo}</button>;
  return (
    <div className={`flex flex-col items-center rounded-3xl border border-dashed border-linha bg-painel/50 text-center ${compacto ? "gap-2 p-5" : "gap-3 px-6 py-10"}`}>
      <div className="relative" aria-hidden>
        <svg width={compacto ? 96 : 140} height={compacto ? 72 : 104} viewBox="0 0 140 104">
          <ellipse cx="70" cy="92" rx="52" ry="8" fill="currentColor" className="text-linha" opacity=".55" />
          <circle cx="70" cy="50" r="40" fill="var(--cor)" opacity=".16" />
          <circle cx="70" cy="50" r="28" fill="var(--cor)" opacity=".16" />
          <circle cx="22" cy="22" r="4" fill="var(--cor)" opacity=".5" />
          <circle cx="120" cy="30" r="3" fill="var(--cor)" opacity=".45" />
          <path d="M112 70 l4 -6 l4 6 l-4 6z" fill="var(--cor)" opacity=".4" />
          <path d="M14 62 h8 M18 58 v8" stroke="var(--cor)" strokeWidth="2" opacity=".5" strokeLinecap="round" />
        </svg>
        <span className={`absolute inset-0 flex items-center justify-center ${compacto ? "pb-3 text-4xl" : "pb-4 text-5xl"}`}>{icone}</span>
      </div>
      <h3 className={compacto ? "text-xl font-bold" : "text-2xl font-bold"}>{titulo}</h3>
      {texto && <p className="max-w-md text-sm text-suave">{texto}</p>}
      {(acao || acao2) && <div className="mt-1 flex flex-wrap justify-center gap-2">{acao && <Botao a={acao} />}{acao2 && <Botao a={acao2} sec />}</div>}
    </div>
  );
}
