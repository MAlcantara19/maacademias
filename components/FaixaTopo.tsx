// Faixa de enfeite (topo da página da academia, cartões do diretório e boas-vindas).
// Não é a faixa de nenhum aluno: cada academia escolhe o estilo em Personalizar academia.
//   preta    = faixa preta lisa, com costura (padrão; serve para qualquer arte)
//   academia = faixa na cor da academia, com costura
//   linha    = só uma linha fina na cor da academia
//   nenhuma  = sem faixa
export type EstiloFaixaTopo = "preta" | "academia" | "linha" | "nenhuma";
export const ESTILOS_FAIXA_TOPO: { id: EstiloFaixaTopo; nome: string }[] = [
  { id: "preta", nome: "Faixa preta" },
  { id: "academia", nome: "Faixa na cor da academia" },
  { id: "linha", nome: "Linha fina" },
  { id: "nenhuma", nome: "Sem faixa" },
];

export function estiloFaixaTopo(academia: any): EstiloFaixaTopo {
  const v = academia?.tema?.faixa_topo;
  return ESTILOS_FAIXA_TOPO.some((x) => x.id === v) ? v : "preta";
}

export function FaixaTopo({ academia, cor, estilo, altura = 14, className = "" }: {
  academia?: any; cor?: string; estilo?: EstiloFaixaTopo; altura?: number; className?: string;
}) {
  const e = estilo || estiloFaixaTopo(academia);
  if (e === "nenhuma") return null;
  const c = cor || academia?.cores?.primaria || "var(--cor)";
  if (e === "linha") return <div aria-hidden className={`w-full rounded-full ${className}`} style={{ height: Math.max(2, Math.round(altura / 4)), background: c }} />;
  const fundo = e === "preta" ? "#111111" : c;
  return (
    <div aria-hidden className={`relative w-full overflow-hidden rounded-sm ${className}`}
      style={{ height: altura, background: fundo, boxShadow: "inset 0 0 0 1px rgba(255,255,255,.14)" }}>
      {/* costuras da faixa */}
      <span className="absolute inset-x-0 top-[28%] border-t border-dashed" style={{ borderColor: "rgba(255,255,255,.18)" }} />
      <span className="absolute inset-x-0 top-[68%] border-t border-dashed" style={{ borderColor: "rgba(255,255,255,.18)" }} />
    </div>
  );
}
