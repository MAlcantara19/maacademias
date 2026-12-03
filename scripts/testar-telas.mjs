// Teste automático das telas logadas (rode com o "npm run dev" ligado em outro terminal):
//   npm run testar:telas                 → admin, professor, aluno e responsável
//   npm run testar:telas -- aluno dona   → só esses papéis
// Variáveis opcionais: BASE (padrão http://localhost:3000) e SLUG (padrão piloto-completo).
// Entra pelas contas de teste do piloto (/api/dev/entrar, só funciona em localhost),
// abre cada tela de app/[slug]/app e acusa erro de servidor, 404 ou queda para o login.
import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const BASE = (process.env.BASE || "http://localhost:3000").replace(/\/$/, "");
const SLUG = process.env.SLUG || "piloto-completo";
const PAPEIS = process.argv.slice(2).length ? process.argv.slice(2) : ["admin", "professor", "aluno", "responsavel"];
const RAIZ = join(process.cwd(), "app", "[slug]", "app");

// todas as telas sem parâmetro na rota (as com [id] ficam de fora)
function telas(dir = RAIZ) {
  const lista = [];
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) { if (!nome.startsWith("[") && !nome.startsWith("(") && !nome.startsWith("_")) lista.push(...telas(p)); }
    else if (nome === "page.tsx") lista.push("/" + relative(RAIZ, dir).split(sep).filter(Boolean).join("/"));
  }
  return lista.map((t) => (t === "/" ? "" : t)).sort();
}

async function entrar(papel) {
  const r = await fetch(`${BASE}/api/dev/entrar?como=${papel}&slug=${SLUG}&json=1`, { redirect: "manual" });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corpo.erro || `HTTP ${r.status}`);
  const cookies = r.headers.getSetCookie().map((c) => c.split(";")[0]).filter((c) => !c.endsWith("="));
  if (!cookies.length) throw new Error("o login não devolveu cookies");
  return cookies.join("; ");
}

async function abrir(caminho, cookie) {
  const t0 = Date.now();
  try {
    const r = await fetch(BASE + caminho, { headers: cookie ? { cookie } : {}, redirect: "manual", signal: AbortSignal.timeout(180000) });
    const html = r.status < 300 ? await r.text() : "";
    const ms = Date.now() - t0;
    if (r.status >= 300 && r.status < 400) {
      const para = r.headers.get("location") || "";
      return { ok: !/\/login/.test(para), aviso: `redireciona → ${para}`, ms };
    }
    if (r.status >= 400) return { ok: false, aviso: `HTTP ${r.status}`, ms };
    if (html.includes("__next_error__")) return { ok: false, aviso: "erro ao montar a tela", ms };
    if (/\bentrar\b.*\bsenha\b/i.test(html) && /<form/i.test(html) && caminho.includes("/app")) return { ok: false, aviso: "caiu na tela de login", ms };
    return { ok: true, ms };
  } catch (e) {
    return { ok: false, aviso: e.name === "TimeoutError" ? "demorou demais (180 s)" : e.message, ms: Date.now() - t0 };
  }
}

const verde = (s) => `\x1b[32m${s}\x1b[0m`, vermelho = (s) => `\x1b[31m${s}\x1b[0m`, cinza = (s) => `\x1b[90m${s}\x1b[0m`;

async function main() {
  try { await fetch(BASE, { signal: AbortSignal.timeout(10000) }); }
  catch { console.error(vermelho(`Não achei o site em ${BASE}. Rode "npm run dev" em outro terminal.`)); process.exit(2); }

  const lista = telas();
  const falhas = [];
  console.log(`\n🧪 ${lista.length} telas × ${PAPEIS.length} papéis em ${BASE}/${SLUG}/app (a 1ª vez compila cada tela, tenha paciência)\n`);

  for (const papel of ["publico"]) {
    for (const c of ["/", `/${SLUG}`, "/login", "/dev"]) {
      const r = await abrir(c);
      console.log(`${r.ok ? verde("✓") : vermelho("✗")} ${papel.padEnd(12)} ${c.padEnd(38)} ${cinza(`${r.ms} ms`)} ${r.aviso ? cinza(r.aviso) : ""}`);
      if (!r.ok) falhas.push(`${papel} ${c}: ${r.aviso}`);
    }
  }
  for (const papel of PAPEIS) {
    let cookie;
    try { cookie = await entrar(papel); }
    catch (e) { console.log(vermelho(`✗ ${papel}: não entrou (${e.message})`)); falhas.push(`${papel}: login (${e.message})`); continue; }
    for (const t of lista) {
      const c = `/${SLUG}/app${t}`;
      const r = await abrir(c, cookie);
      console.log(`${r.ok ? verde("✓") : vermelho("✗")} ${papel.padEnd(12)} ${c.padEnd(38)} ${cinza(`${r.ms} ms`)} ${r.aviso ? cinza(r.aviso) : ""}`);
      if (!r.ok) falhas.push(`${papel} ${c}: ${r.aviso}`);
    }
  }
  console.log(falhas.length ? `\n${vermelho(`${falhas.length} problema(s):`)}\n - ${falhas.join("\n - ")}\n` : `\n${verde("Tudo certo! Nenhuma tela quebrou.")}\n`);
  process.exit(falhas.length ? 1 : 0);
}
main();
