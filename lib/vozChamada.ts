// Chamada por voz: descobre quais alunos foram falados, em qualquer ordem.
// Funciona sem internet extra (só texto). Regras:
//  • nome completo, apelido, "primeiro nome + outro nome" (João Pedro, João Silva)
//    ou um nome sozinho, desde que só um aluno da turma tenha aquilo;
//  • grafias parecidas valem igual (Kauã/Cauã, Thiago/Tiago, Luiz/Luis, Yasmin/Iasmim);
//  • números: "aluno 5, 2, 1" marca os alunos 5, 2 e 1 (nomes com número, como nos pilotos);
//  • cada palavra falada só serve para um aluno (João Pedro não marca também o Pedro Henrique).

export type AlunoVoz = { id: string; nomes: string[] }; // nomes[0] = nome completo; os outros = apelidos

const NUMEROS: Record<string, string> = {
  zero: "0", um: "1", uma: "1", dois: "2", duas: "2", tres: "3", quatro: "4", cinco: "5", seis: "6", sete: "7",
  oito: "8", nove: "9", dez: "10", onze: "11", doze: "12", treze: "13", quatorze: "14", catorze: "14", quinze: "15",
  dezesseis: "16", dezessete: "17", dezoito: "18", dezenove: "19", vinte: "20",
};
// palavras que não ajudam a achar ninguém
const LIGACAO = new Set(["da", "de", "do", "das", "dos", "e", "o", "a", "os", "as", "y", "van", "von", "di", "du"]);

function texto(t: string) {
  return t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

// "Chave de som": junta grafias que soam igual
export function somDe(p: string) {
  if (/^\d+$/.test(p)) return String(Number(p)); // 05 → 5
  let s = p;
  s = s.replace(/ph/g, "f").replace(/th/g, "t").replace(/sh/g, "x").replace(/ch/g, "x")
    .replace(/qu(?=[ei])/g, "c").replace(/gu(?=[ei])/g, "g").replace(/q/g, "c").replace(/k/g, "c")
    .replace(/w/g, "v").replace(/y/g, "i")
    .replace(/c(?=[ei])/g, "s").replace(/z$/g, "s").replace(/^h/, "")
    .replace(/(.)\1+/g, "$1")          // letras dobradas
    .replace(/([aeiou])[mn]$/, "$1");  // Kauan/Kauã, Yasmin/Iasmim
  return s;
}

// cada palavra falada: a chave de som (k) e como foi dita (w)
function palavrasDitas(t: string) {
  return texto(t).split(" ").filter(Boolean).map((w) => ({ w, n: NUMEROS[w] || w }))
    .filter((x) => !LIGACAO.has(x.n)).map((x) => ({ w: x.w, k: somDe(x.n) })).filter((x) => x.k);
}
const palavras = (t: string) => palavrasDitas(t).map((x) => x.k);

function distancia(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// parecido: igual, ou 1 letra de diferença em nome comprido (o reconhecedor erra uma letra)
const igual = (a: string, b: string, solto: boolean) => a === b || (solto && a.length >= 6 && b.length >= 6 && !/\d/.test(a + b) && distancia(a, b) <= 1);

type Candidato = { id: string; seq: string[] };
export type Voz = { candidatos: Candidato[]; conhecidas: Set<string> };

// Monta os jeitos de chamar cada aluno e descarta os que valem para mais de um
export function prepararVoz(alunos: AlunoVoz[]): Voz {
  const conhecidas = new Set<string>();
  const porChave = new Map<string, Set<string>>();
  const lista: Candidato[] = [];
  const por = (id: string, seq: string[]) => {
    if (!seq.length) return;
    seq.forEach((w) => conhecidas.add(w));
    const k = seq.join(" ");
    if (!porChave.has(k)) porChave.set(k, new Set());
    if (!porChave.get(k)!.has(id)) { porChave.get(k)!.add(id); lista.push({ id, seq }); }
  };
  for (const a of alunos) {
    const [completo, ...apelidos] = a.nomes.filter(Boolean);
    const p = palavras(completo || "");
    por(a.id, p);                                        // nome completo
    for (let i = 1; i < p.length; i++) por(a.id, [p[0], p[i]]); // primeiro + outro (João Pedro, João Silva)
    for (let i = 1; i + 1 < p.length; i++) por(a.id, [p[i], p[i + 1]]); // dois nomes do meio (Pedro Henrique)
    for (const w of p) if (w.length >= 3 || /^\d+$/.test(w)) por(a.id, [w]); // um nome só
    for (const ap of apelidos) { const q = palavras(ap); por(a.id, q); }
  }
  // só fica o que aponta para um aluno só; os mais compridos primeiro
  const candidatos = lista.filter((c) => porChave.get(c.seq.join(" "))!.size === 1).sort((x, y) => y.seq.length - x.seq.length);
  return { candidatos, conhecidas };
}

// Devolve os alunos falados e as palavras que não serviram para ninguém
export function quemFoiFalado(fala: string, { candidatos, conhecidas }: Voz) {
  const ditas = palavrasDitas(fala);
  const s = ditas.map((x) => x.k);
  const usado = new Array(s.length).fill(false);
  const achados = new Set<string>();
  for (const solto of [false, true]) {          // 1º só igual; depois aceita 1 letra de diferença
    for (const c of candidatos) {
      const n = c.seq.length;
      for (let i = 0; i + n <= s.length; i++) {
        let ok = true;
        // no modo "parecido", palavra que é nome de alguém da turma não vira outro aluno (Mariana ≠ Mariano)
        for (let j = 0; j < n && ok; j++) ok = !usado[i + j] && igual(s[i + j], c.seq[j], solto && !conhecidas.has(s[i + j]));
        if (!ok) continue;
        achados.add(c.id);
        for (let j = 0; j < n; j++) usado[i + j] = true;
      }
    }
  }
  const sobrou = ditas.filter((_, i) => !usado[i]).map((x) => x.w);
  return { ids: Array.from(achados), sobrou };
}
