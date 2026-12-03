"use client";
// "Entrar com Google" (precisa do Google ligado no Supabase: Authentication → Sign In / Providers → Google)
export async function entrarComGoogle(sb: any, depois = ""): Promise<string> {
  const volta = `${window.location.origin}/auth/callback${depois ? `?next=${encodeURIComponent(depois)}` : ""}`;
  const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: volta, queryParams: { prompt: "select_account" } } });
  if (!error) return "";
  return /provider is not enabled|Unsupported provider/i.test(error.message)
    ? "O login com Google ainda não foi ligado no sistema. Use e-mail e senha por enquanto."
    : error.message;
}

// Ligar a conta Google a quem já entra com WhatsApp/e-mail e senha (as duas formas passam a valer).
// Precisa de "Allow manual linking" ligado no Supabase (Authentication → Sign In / Providers).
export async function ligarGoogle(sb: any, voltarPara: string): Promise<string> {
  const volta = `${window.location.origin}/auth/callback?next=${encodeURIComponent(voltarPara)}`;
  const { error } = await sb.auth.linkIdentity({ provider: "google", options: { redirectTo: volta, queryParams: { prompt: "select_account" } } });
  if (!error) return "";
  if (/manual linking/i.test(error.message)) return "Ligar o Google ainda não foi ativado no sistema. Avise o suporte do MA Academias.";
  if (/provider is not enabled|Unsupported provider/i.test(error.message)) return "O login com Google ainda não foi ligado no sistema.";
  return error.message;
}

// Esta conta já tem o Google ligado?
export async function temGoogle(sb: any): Promise<boolean> {
  try {
    const { data } = await sb.auth.getUserIdentities();
    return (data?.identities || []).some((i: any) => i.provider === "google");
  } catch { return false; }
}

// O Google está ligado no Supabase? (lê a configuração pública do login; 1x por aparelho a cada 10 min)
export async function googleLigado(): Promise<boolean> {
  try {
    const c = sessionStorage.getItem("ma_google");
    if (c) { const [v, t] = c.split("|"); if (Date.now() - Number(t) < 600000) return v === "1"; }
  } catch { /* */ }
  try {
    const { SUPABASE_URL, SUPABASE_CHAVE } = await import("@/lib/supabase/chaves");
    const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_CHAVE } });
    const j = await r.json();
    const v = !!j?.external?.google;
    try { sessionStorage.setItem("ma_google", `${v ? 1 : 0}|${Date.now()}`); } catch { /* */ }
    return v;
  } catch { return true; } // sem conseguir saber: mostra o botão (o erro explica se não estiver ligado)
}

export function IconeGoogle() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
