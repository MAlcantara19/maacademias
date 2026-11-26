// Fichas das técnicas numa pasta do Google Drive: liga cada arquivo à técnica pelo nome
// (mesma regra do app do Dojô Alcântara). Ex.: "Kesa Gatame (2).JPG" → Kesa-gatame.

export type ArquivoDrive = { id: string; nome: string; tipo: "foto" | "video" | "pdf" };

/** Tira acento, extensão, "(1)", "cópia" e símbolos: "Kesa Gatame (2).JPG" vira "kesagatame". */
export function normalizar(nome: string): string {
  return nome
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/, "")
    .replace(/[\s_-]+(\d{1,2}|v\d{1,2})$/, "") // "harai-goshi 2": segunda ficha da mesma técnica
    .replace(/\(\d+\)/g, "")
    .replace(/\bcopia\b|\bcopy\b/g, "")
    .replace(/barai/g, "harai")
    .replace(/[^a-z0-9]/g, "");
}

function distancia(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Código da pasta a partir do link ("…/folders/CODIGO?usp=…") ou do próprio código. */
export function idDaPasta(link: string): string {
  const t = link.trim();
  const m = t.match(/folders\/([\w-]{10,})/) || t.match(/[?&]id=([\w-]{10,})/);
  if (m) return m[1];
  return /^[\w-]{10,}$/.test(t) ? t : "";
}

type Tec = { id: string; nome: string; nome_original?: string | null };

/** Acha a técnica do arquivo: igual, ou muito parecida (1 ou 2 letras de diferença, sem empate). */
export function casar(nomeArquivo: string, tecnicas: Tec[]): { id?: string; sugestao?: string } {
  const k = normalizar(nomeArquivo);
  if (!k) return {};
  const chaves = tecnicas.flatMap((t) => [t.nome_original, t.nome].filter(Boolean).map((n) => ({ id: t.id, nome: (t.nome_original || t.nome) as string, chave: normalizar(n as string) })));
  const exata = chaves.find((c) => c.chave === k);
  if (exata) return { id: exata.id };
  const ordem = chaves.map((c) => ({ c, d: distancia(k, c.chave) })).sort((x, y) => x.d - y.d);
  const [m1, m2] = ordem;
  if (!m1) return {};
  const limite = k.length >= 11 ? 2 : k.length >= 7 ? 1 : 0;
  if (m1.d <= limite && (!m2 || m2.d > m1.d || m2.c.id === m1.c.id)) return { id: m1.c.id };
  return m1.d <= 4 ? { sugestao: m1.c.nome } : {};
}

export const imagemDrive = (id: string) => `https://drive.google.com/thumbnail?id=${id}&sz=w1000`;

/** Lê a pasta: com a chave do Google direto do navegador, ou pelo servidor (GOOGLE_API_KEY). */
export async function lerPasta(pasta: string, chave?: string): Promise<ArquivoDrive[]> {
  if (chave) {
    const q = `'${pasta}' in parents and trashed = false and (mimeType contains 'image/' or mimeType = 'application/pdf')`;
    const p = new URLSearchParams({ q, pageSize: "500", fields: "files(id,name,mimeType)", key: chave });
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?${p.toString()}`);
    const j = await r.json();
    if (!r.ok) throw new Error(j?.error?.message || `Erro ${r.status}`);
    return (j.files || []).map((f: any) => ({ id: f.id, nome: f.name, tipo: f.mimeType === "application/pdf" ? "pdf" : f.mimeType.startsWith("video") ? "video" : "foto" }));
  }
  const r = await fetch(`/api/drive?pasta=${encodeURIComponent(pasta)}&fichas=1`);
  const j = await r.json();
  if (!r.ok) throw new Error(j?.erro || `Erro ${r.status}`);
  return (j.arquivos || []).map((f: any) => ({ id: f.id, nome: f.nome, tipo: f.tipo }));
}
