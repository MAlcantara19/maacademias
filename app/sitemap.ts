import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_CHAVE } from "@/lib/supabase/chaves";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://maacademias.vercel.app";
export const revalidate = 3600;

// Mapa do site para o Google: páginas gerais e a página de cada academia do diretório
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const fixas = ["", "/planos", "/comecar", "/conheca"].map((p) => ({ url: `${SITE}${p}`, changeFrequency: "weekly" as const, priority: p ? 0.6 : 1 }));
  try {
    const sb = createClient(SUPABASE_URL, SUPABASE_CHAVE, { auth: { persistSession: false } });
    const { data } = await sb.from("diretorio_academias").select("slug, demonstracao");
    return [...fixas, ...(data || []).filter((a: any) => !a.demonstracao).map((a: any) => ({ url: `${SITE}/${a.slug}`, changeFrequency: "weekly" as const, priority: 0.9 }))];
  } catch {
    return fixas;
  }
}
