"use client";
import { linhaLogin } from "@/lib/loginWhats";

// Cria o login com senha provisória. Sem e-mail no cadastro, o login é o WhatsApp.
// whats: usa este número como login (mesmo que o cadastro tenha e-mail).
export async function criarLogin(sb: any, perfil_id: string, senha?: string, whats?: string | null): Promise<{ email?: string; senha?: string; whats?: boolean; erro?: string }> {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch("/api/criar-login", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
    body: JSON.stringify({ perfil_id, senha, whats: whats || undefined }),
  });
  const j = await r.json().catch(() => ({}));
  return r.ok ? j : { erro: j.erro || "Não foi possível criar o login." };
}

export const textoAcesso = (academia: string, email: string, senha: string, link: string) =>
  `Olá! Seu acesso ao app da ${academia}:\n\n🌐 ${link}\n${linhaLogin(email)}\n🔑 Senha provisória: ${senha}\n\nDepois de entrar, se quiser, troque por uma senha só sua em Minha conta.`;
