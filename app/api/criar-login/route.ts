import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_CHAVE } from "@/lib/supabase/chaves";
import { emailDoWhats, senhaProvisoria, whatsValido } from "@/lib/loginWhats";

export const runtime = "nodejs";

// A equipe (ou o master) cria o login de uma pessoa com senha provisória.
// Sem e-mail no cadastro, o login é o WhatsApp (DDD + número). Trocar a senha
// depois é opcional: fica o aviso "atualização de senha pendente".
export async function POST(req: Request) {
  const secreta = process.env.SUPABASE_SECRET_KEY;
  if (!secreta) return NextResponse.json({ erro: "Falta a variável SUPABASE_SECRET_KEY no servidor." }, { status: 500 });

  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  const { perfil_id, senha: senhaEscolhida, whats } = await req.json().catch(() => ({}));
  if (!token || !perfil_id) return NextResponse.json({ erro: "Pedido incompleto." }, { status: 400 });

  // Confere, com as regras de acesso de quem pediu, se é da equipe dessa pessoa
  const comoUsuario = createClient(SUPABASE_URL, SUPABASE_CHAVE, {
    global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
  });
  const { data: pode } = await comoUsuario.rpc("sou_equipe_do_perfil", { pf: perfil_id });
  if (!pode) return NextResponse.json({ erro: "Sem permissão." }, { status: 403 });

  const admin = createClient(SUPABASE_URL, secreta, { auth: { persistSession: false } });
  const { data: perfil } = await admin.from("perfis").select("id, email, user_id, nome, telefone").eq("id", perfil_id).maybeSingle();
  if (!perfil) return NextResponse.json({ erro: "Cadastro não encontrado." }, { status: 404 });
  if (perfil.user_id) return NextResponse.json({ erro: "Essa pessoa já tem login. Use “Nova senha” se ela esqueceu." }, { status: 400 });

  // WhatsApp como login: o que veio agora, ou o do cadastro (se não tiver e-mail)
  const tel = typeof whats === "string" && whats.trim() ? whats.trim() : perfil.email ? null : perfil.telefone;
  if (tel && !whatsValido(tel)) return NextResponse.json({ erro: "Confira o WhatsApp: DDD + número (ex.: 24 99999-9999)." }, { status: 400 });
  const email = tel ? emailDoWhats(tel) : perfil.email;
  if (!email) return NextResponse.json({ erro: "Cadastre o WhatsApp (ou o e-mail) da pessoa antes." }, { status: 400 });

  // senha provisória escolhida por quem cadastrou (mín. 6 caracteres) ou gerada (nome + 4 números)
  const senha = typeof senhaEscolhida === "string" && senhaEscolhida.trim().length >= 6 ? senhaEscolhida.trim() : senhaProvisoria(perfil.nome);
  const { data: criado, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) {
    const msg = error.message.includes("already")
      ? tel ? "Esse WhatsApp já é login de outra conta. Use outro número ou peça para a pessoa entrar com a senha dela." : "Já existe um login com esse e-mail. Peça para a pessoa usar “Esqueci a senha”."
      : error.message;
    return NextResponse.json({ erro: msg }, { status: 400 });
  }
  const dados: any = { user_id: criado.user.id, trocar_senha: true, boas_vindas_em: null };
  if (tel && !perfil.telefone) dados.telefone = tel;
  await admin.from("perfis").update(dados).eq("id", perfil_id);
  return NextResponse.json({ ok: true, email, senha, whats: !!tel });
}
