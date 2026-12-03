// Login pelo WhatsApp, sem e-mail: por baixo, o Supabase precisa de um e-mail, então
// a conta ganha um endereço técnico (DDD+número@whatsapp.maacademias.app) que
// ninguém vê. A pessoa entra digitando o WhatsApp (DDD + número, sem o +55) e a senha.
// Vale no servidor e no navegador.

export const DOMINIO_WHATS = "whatsapp.maacademias.app";

export const ehEmailWhats = (e?: string | null) => !!e && e.toLowerCase().endsWith("@" + DOMINIO_WHATS);

// "+55 (24) 99292-4519" → "24992924519" (DDD + número)
export function digitosWhats(t?: string | null) {
  let d = String(t || "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  return d;
}

export const whatsValido = (t?: string | null) => { const d = digitosWhats(t); return d.length === 10 || d.length === 11; };

export const emailDoWhats = (t?: string | null) => `${digitosWhats(t)}@${DOMINIO_WHATS}`;

// "24992924519" → "24 99292-4519" (o jeito de digitar no login)
export function loginLegivel(t?: string | null) {
  const d = digitosWhats(ehEmailWhats(t) ? String(t).split("@")[0] : t);
  if (d.length === 11) return `${d.slice(0, 2)} ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 2)} ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

// O que mostrar como "seu login": o e-mail de verdade ou o WhatsApp
export const loginParaMostrar = (email?: string | null) => (ehEmailWhats(email) ? loginLegivel(email) : email || "");

// Linha da mensagem de acesso
export const linhaLogin = (email?: string | null) =>
  ehEmailWhats(email) ? `📱 Login: ${loginLegivel(email)} (seu WhatsApp com DDD, sem o +55)` : `📧 E-mail: ${email || ""}`;

// Senha provisória fácil de ditar: primeiro nome + 4 números (ex.: Carlos4821)
export function senhaProvisoria(nome?: string | null) {
  const base = String(nome || "Treino").trim().split(/\s+/)[0].normalize("NFD").replace(/[^A-Za-z]/g, "") || "Treino";
  const n = Math.floor(1000 + Math.random() * 9000);
  return base.charAt(0).toUpperCase() + base.slice(1).toLowerCase() + n;
}
