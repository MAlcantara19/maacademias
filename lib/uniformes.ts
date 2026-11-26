// Judogi e faixa: tamanho que o aluno usa, quando foi conferido e se ficou bom.
// Criança cresce rápido: depois de 3 meses sem conferir, aparece o ⚠️.

export const PRAZO_CONFERIR_DIAS = 90;

export const TAMANHOS_JUDOGI = ["M000", "M00", "M0", "M1", "M2", "M3", "M4", "A0", "A1", "A2", "A3", "A4", "A5", "A6"];
export const TAMANHOS_FAIXA = ["2,00 m", "2,20 m", "2,40 m", "2,60 m", "2,80 m", "3,00 m", "3,20 m", "3,40 m"];

export const AVALIACOES: Record<"judogi" | "faixa", { id: string; nome: string }[]> = {
  judogi: [{ id: "bom", nome: "Ficou bom" }, { id: "grande", nome: "Grande" }, { id: "largo", nome: "Largo" }, { id: "curto", nome: "Curto" }, { id: "apertado", nome: "Apertado" }],
  faixa: [{ id: "bom", nome: "Ficou boa" }, { id: "largo", nome: "Larga" }, { id: "comprido", nome: "Muito comprida" }, { id: "curto", nome: "Curta" }],
};
export const NOME_AVALIACAO: Record<string, string> = {
  bom: "ficou bom", grande: "grande", largo: "largo", curto: "curto", apertado: "apertado", comprido: "muito comprido",
};

export function diasDesde(iso?: string | null) {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso + "T12:00:00").getTime()) / 86400000);
}

// ⚠️ quando: nunca conferiu, passou do prazo, ou da última vez não ficou bom
export function alertaUniforme(tamanho?: string | null, data?: string | null, avaliacao?: string | null) {
  if (!tamanho) return { alerta: true, texto: "sem tamanho" };
  if (avaliacao && avaliacao !== "bom") return { alerta: true, texto: `trocar: ${NOME_AVALIACAO[avaliacao] || avaliacao}` };
  const d = diasDesde(data);
  if (d != null && d > PRAZO_CONFERIR_DIAS) return { alerta: true, texto: `conferido há ${Math.floor(d / 30)} meses` };
  if (!avaliacao) return { alerta: false, texto: "indicado, falta conferir" };
  return { alerta: false, texto: "ficou bom" };
}
