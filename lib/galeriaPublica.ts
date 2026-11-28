// Fotos do feed que a equipe marcou "🌐 na página" (só no servidor: as fotos ficam
// guardadas no espaço privado e aqui viram links que valem 1 dia).
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/supabase/chaves";

export type FotoPublica = { url: string; grande: string; legenda: string | null };

export async function fotosPublicas(academiaId: string, limite = 12): Promise<FotoPublica[]> {
  const secreta = process.env.SUPABASE_SECRET_KEY;
  if (!secreta) return [];
  try {
    const admin = createClient(SUPABASE_URL, secreta, { auth: { persistSession: false } });
    const { data: posts, error } = await admin.from("posts")
      .select("id, legenda, criado_em, post_midias(url, miniatura, tipo, ordem)")
      .eq("academia_id", academiaId).eq("publico", true).eq("oculto", false)
      .order("criado_em", { ascending: false }).limit(limite);
    if (error || !posts) return [];
    const itens: { url: string; mini: string; legenda: string | null }[] = [];
    for (const p of posts as any[]) {
      for (const m of (p.post_midias || []).filter((x: any) => x.tipo === "foto").sort((a: any, b: any) => a.ordem - b.ordem)) {
        if (itens.length >= limite) break;
        itens.push({ url: m.url, mini: m.miniatura || m.url, legenda: p.legenda });
      }
    }
    const privados = Array.from(new Set(itens.flatMap((i) => [i.url, i.mini]).filter((u) => u.startsWith("privado:")).map((u) => u.slice(8))));
    const assinadas = new Map<string, string>();
    if (privados.length) {
      const { data } = await admin.storage.from("privado").createSignedUrls(privados, 86400);
      (data || []).forEach((d: any) => d.signedUrl && assinadas.set("privado:" + d.path, d.signedUrl));
    }
    const resolve = (u: string) => (u.startsWith("privado:") ? assinadas.get(u) || "" : u);
    return itens.map((i) => ({ url: resolve(i.mini), grande: resolve(i.url), legenda: i.legenda })).filter((i) => i.url);
  } catch {
    return [];
  }
}
