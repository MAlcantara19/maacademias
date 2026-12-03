import { NextResponse } from "next/server";

export const runtime = "nodejs";

// Prévia de um link (título, descrição, imagem), como o WhatsApp mostra.
// Usada na lojinha: o site da loja não deixa ser aberto dentro do app (iframe),
// então o app mostra este cartão e um botão para abrir a loja.
const PRIVADO = /^(localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?|\[?f[cd])/i;

function meta(html: string, chaves: string[]) {
  for (const k of chaves) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*>`, "i");
    const tag = html.match(re)?.[0];
    const v = tag?.match(/content=["']([^"']*)["']/i)?.[1];
    if (v) return v;
  }
  return null;
}
const texto = (s?: string | null) => (s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();

export async function GET(req: Request) {
  const alvo = new URL(req.url).searchParams.get("url") || "";
  let u: URL;
  try { u = new URL(alvo); } catch { return NextResponse.json({ erro: "Link inválido." }, { status: 400 }); }
  if (u.protocol !== "https:" || PRIVADO.test(u.hostname) || !u.hostname.includes(".") || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) {
    return NextResponse.json({ erro: "Use um link https de um site." }, { status: 400 });
  }
  try {
    const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (MA Academias; previa de link)" }, redirect: "follow", signal: AbortSignal.timeout(6000) });
    if (!r.ok) return NextResponse.json({ erro: `O site respondeu ${r.status}.`, url: u.toString() }, { status: 200 });
    const html = (await r.text()).slice(0, 300_000);
    const abs = (x?: string | null) => { try { return x ? new URL(texto(x), r.url).toString() : null; } catch { return null; } };
    const titulo = texto(meta(html, ["og:title", "twitter:title"]) || html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]);
    const icone = html.match(/<link[^>]+rel=["'](?:apple-touch-icon|icon|shortcut icon)["'][^>]*>/i)?.[0]?.match(/href=["']([^"']+)["']/i)?.[1];
    const dados = {
      url: r.url, site: u.hostname,
      titulo: titulo || u.hostname,
      descricao: texto(meta(html, ["og:description", "description", "twitter:description"])) || null,
      imagem: abs(meta(html, ["og:image", "twitter:image"])),
      icone: abs(icone),
      // o site deixa (ou não) ser aberto dentro de outro site
      embutivel: !/deny|sameorigin/i.test(r.headers.get("x-frame-options") || "") && !/frame-ancestors\s+'none'/i.test(r.headers.get("content-security-policy") || ""),
    };
    return NextResponse.json(dados, { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } });
  } catch {
    return NextResponse.json({ erro: "Não deu para abrir o site agora.", url: u.toString() }, { status: 200 });
  }
}
