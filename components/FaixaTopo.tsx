// Faixa de enfeite (topo da página da academia, cartões do diretório e boas-vindas).
// Não é a faixa de nenhum aluno: cada academia escolhe o estilo em Personalizar academia.
//   preta    = faixa preta lisa (padrão; serve para qualquer arte)
//   academia = faixa lisa na cor da academia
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
  // faixa reta e lisa; a preta ganha um contorno fino para aparecer no fundo escuro
  return <div aria-hidden className={`w-full rounded-sm ${className}`}
    style={{ height: altura, background: fundo, boxShadow: e === "preta" ? "inset 0 0 0 1px rgba(255,255,255,.16)" : undefined }} />;
}
