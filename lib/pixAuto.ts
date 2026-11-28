// Pix automático pelo Mercado Pago (só no servidor). Cada academia usa a própria conta:
// o Access Token fica em pix_integracoes (o app não lê; só o servidor, com a chave secreta).
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_CHAVE } from "@/lib/supabase/chaves";

export const API_MP = "https://api.mercadopago.com/v1/payments";

export function clienteAdmin() {
  const secreta = process.env.SUPABASE_SECRET_KEY;
  if (!secreta) throw new Error("Falta a variável SUPABASE_SECRET_KEY no servidor.");
  return createClient(SUPABASE_URL, secreta, { auth: { persistSession: false } });
}
export function clienteDoUsuario(token: string) {
  return createClient(SUPABASE_URL, SUPABASE_CHAVE, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
}

export async function tokenDaAcademia(admin: any, academiaId: string): Promise<string | null> {
  const { data } = await admin.from("pix_integracoes").select("token").eq("academia_id", academiaId).eq("ativo", true).maybeSingle();
  return data?.token || null;
}

export async function buscarPagamento(token: string, id: string | number) {
  const r = await fetch(`${API_MP}/${id}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  return r.ok ? r.json() : null;
}

// Pagamento aprovado → dá baixa na mensalidade (uma vez só)
export async function darBaixaSePago(admin: any, academiaId: string, pagamento: any): Promise<boolean> {
  if (!pagamento || pagamento.status !== "approved") return false;
  const cobrancaId = String(pagamento.external_reference || "");
  if (!/^[0-9a-f-]{36}$/.test(cobrancaId)) return false;
  const pagoEm = String(pagamento.date_approved || new Date().toISOString());
  const dia = new Date(pagoEm).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const { data } = await admin.from("cobrancas")
    .update({ status: "paga", pago_em: dia, valor_pago: Number(pagamento.transaction_amount), forma: "pix", pix_id: String(pagamento.id) })
    .eq("id", cobrancaId).eq("academia_id", academiaId).eq("status", "aberta").select("id");
  return !!(data && data.length);
}
