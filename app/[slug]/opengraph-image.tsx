import { ImageResponse } from "next/og";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_CHAVE } from "@/lib/supabase/chaves";

// Imagem que aparece ao compartilhar o link da academia (WhatsApp, Instagram, Google)
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Página da academia";

export default async function Imagem({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sb = createClient(SUPABASE_URL, SUPABASE_CHAVE, { auth: { persistSession: false } });
  const { data: a } = await sb.from("academias").select("id, nome, slogan, cidade, logo_url, cores").eq("slug", slug).maybeSingle();
  const { data: mods } = a ? await sb.from("modalidades").select("nome, icone").eq("academia_id", a.id).eq("ativa", true).order("ordem").limit(5) : { data: [] as any[] };
  const cor = a?.cores?.primaria || "#7c3aed";
  // o gerador de imagem só lê PNG e JPG (webp/svg ficam com a inicial)
  const logo = a?.logo_url && /^https?:/.test(a.logo_url) && /\.(png|jpe?g)(\?|$)/i.test(a.logo_url) ? a.logo_url : null;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64, background: `linear-gradient(135deg, #0b1020 0%, #121a36 55%, ${cor} 140%)`, color: "#fff", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 36 }}>
          {logo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={logo} alt="" width={170} height={170} style={{ borderRadius: 28, objectFit: "contain", background: "rgba(255,255,255,.06)" }} />
            : <div style={{ width: 170, height: 170, borderRadius: 28, background: cor, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 96, fontWeight: 800 }}>{(a?.nome || "A").slice(0, 1)}</div>}
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 820 }}>
            <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05 }}>{a?.nome || "Academia"}</div>
            {a?.slogan && <div style={{ fontSize: 34, opacity: 0.85, marginTop: 12 }}>{String(a.slogan).slice(0, 80)}</div>}
          </div>
        </div>
        <div style={{ height: 14, width: "100%", background: "#111", borderRadius: 4, boxShadow: "inset 0 0 0 2px rgba(255,255,255,.15)" }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, maxWidth: 820 }}>
            {(mods || []).map((m: any) => (
              <div key={m.nome} style={{ fontSize: 30, padding: "8px 22px", borderRadius: 999, border: `3px solid ${cor}`, background: "rgba(0,0,0,.25)" }}>{m.nome}</div>
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", fontSize: 28, opacity: 0.9 }}>
            {a?.cidade && <div style={{ display: "flex" }}>{`${a.cidade}`}</div>}
            <div style={{ fontWeight: 700, color: "#fff" }}>Aula experimental grátis</div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
