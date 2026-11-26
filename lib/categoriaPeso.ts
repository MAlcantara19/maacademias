// Categoria de peso: onde o atleta está, quanto falta e quanto sobra.
// As categorias vêm do banco (classes_idade + categorias_peso). No judô é a tabela oficial 2026.

export type Categoria = { nome: string; limite_kg: number | null; ordem?: number | null };

export const MARGEM_IDEAL = 2; // o ideal é ficar 2 kg abaixo do limite (sobra para o dia da pesagem)

const r1 = (n: number) => Math.round(n * 10) / 10;
export const kg = (n: number) => `${r1(n).toLocaleString("pt-BR")} kg`;

export type SituacaoPeso = {
  atual: Categoria;
  abaixo: Categoria | null;      // categoria de baixo
  acima: Categoria | null;       // categoria de cima
  folga: number | null;          // quanto pode ganhar sem mudar (null = categoria aberta)
  apertado: boolean;             // menos de 2 kg de folga
  perderPara: number | null;     // quanto perder para entrar na de baixo
  perderIdeal: number | null;    // ...e ficar 2 kg abaixo do limite dela
};

// categorias já do sexo/classe do atleta, em qualquer ordem
export function situacaoPeso(cats: Categoria[], peso: number): SituacaoPeso | null {
  if (!cats.length || !peso) return null;
  const l = [...cats].sort((a, b) => (a.limite_kg ?? 1e9) - (b.limite_kg ?? 1e9));
  const i = l.findIndex((c) => c.limite_kg == null || peso <= Number(c.limite_kg));
  if (i < 0) return null;
  const atual = l[i], abaixo = i > 0 ? l[i - 1] : null, acima = l[i + 1] || null;
  const lim = atual.limite_kg == null ? null : Number(atual.limite_kg);
  const folga = lim == null ? null : r1(lim - peso);
  const limBaixo = abaixo?.limite_kg != null ? Number(abaixo.limite_kg) : null;
  return {
    atual, abaixo, acima, folga,
    apertado: folga != null && folga < MARGEM_IDEAL,
    perderPara: limBaixo != null ? r1(peso - limBaixo) : null,
    perderIdeal: limBaixo != null ? r1(peso - (limBaixo - MARGEM_IDEAL)) : null,
  };
}
