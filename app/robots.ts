import type { MetadataRoute } from "next";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://maacademias.vercel.app";

// O Google pode ler as páginas públicas; a área logada, o master e as APIs ficam de fora
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/master", "/api/", "/*/app", "/*/app/", "/login", "/convite/", "/minha-conta"] }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
