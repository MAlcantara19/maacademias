"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseNavegador } from "@/lib/supabase/client";
import { FaixaTopo } from "./FaixaTopo";
import { loginLegivel } from "@/lib/loginWhats";

// Primeiro acesso: boas-vindas. Trocar a senha provisória é OPCIONAL:
// "agora não" deixa o aviso "atualização de senha pendente" no início e em Minha conta.
export function BoasVindas({ perfil, academia, equipe }: { perfil: any; academia: any; equipe: boolean }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(!!perfil && !perfil.boas_vindas_em);
  const [whats, setWhats] = useState<string>(perfil?.telefone || "");
  const [senha, setSenha] = useState("");
  const [senha2, setSenha2] = useState("");
  const [verSenha, setVerSenha] = useState(false);
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const provisoria = !!perfil?.trocar_senha;

  async function concluir(trocar: boolean) {
    const sb = supabaseNavegador();
    setMsg("");
    if (trocar) {
      if (senha.length < 6) return setMsg("A nova senha precisa ter pelo menos 6 caracteres.");
      if (senha !== senha2) return setMsg("As duas senhas não são iguais.");
    }
    setOcupado(true);
    if (trocar) {
      const { error } = await sb.auth.updateUser({ password: senha });
      if (error) { setOcupado(false); return setMsg("Não foi possível trocar a senha: " + error.message); }
    }
    // confere o WhatsApp do cadastro (é por ele que chegam os avisos e dá para entrar no app)
    if (whats.trim() && whats.trim() !== (perfil.telefone || "")) {
      const d = whats.replace(/\D/g, "");
      if (d.length < 10 || d.length > 13) { setOcupado(false); return setMsg("Confira o WhatsApp: DDD + número (ex.: 24 99999-9999)."); }
      await sb.rpc("conferir_meu_whatsapp", { p_telefone: whats.trim() }).then(() => {}, () => {});
    }
    // sem a atualização 37 a função não tem o parâmetro: chama do jeito antigo
    const r = await sb.rpc("marcar_boas_vindas", { p_senha_trocada: trocar || !provisoria });
    if (r.error) await sb.rpc("marcar_boas_vindas");
    setOcupado(false);
    setAberto(false);
    router.refresh();
  }

  if (!aberto) return null;
  const nome = (perfil.apelido || perfil.nome || "").split(" ")[0];
  const dicas = equipe
    ? ["Faça a chamada em segundos (tem até chamada por voz).", "Veja quem sumiu e chame no WhatsApp com um toque.", "Campeonatos, mensalidades e exames de faixa ficam no menu “Mais”."]
    : ["Veja seus horários e a próxima aula.", "Acompanhe sua frequência, sua sequência 🔥 e sua faixa.", "Ative as notificações para não perder aula, pesagem e avisos."];
  const login = perfil.email || (perfil.telefone ? `${loginLegivel(perfil.telefone)} (WhatsApp)` : "—");

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-4 sm:items-center" role="dialog" aria-modal aria-labelledby="bv-titulo">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-painel shadow-2xl">
        <FaixaTopo academia={academia} altura={12} className="rounded-none" />
        <div className="space-y-4 p-6">
          <h2 id="bv-titulo" className="text-4xl font-extrabold">Bem-vindo, {nome}! 🥋</h2>
          <p className="text-suave">Este é o app da <b className="text-texto">{academia.nome}</b>. Por aqui você:</p>
          <ul className="space-y-1.5">{dicas.map((d) => <li key={d}>✓ {d}</li>)}</ul>
          <div className="space-y-2 rounded-2xl bg-painel2 p-4">
            <p className="font-semibold">Seus contatos</p>
            <p className="text-sm text-suave">Seu login: <b className="text-texto">{login}</b></p>
            <label className="block text-sm">Seu WhatsApp
              <input className="campo" type="tel" inputMode="tel" placeholder="(24) 99999-9999" value={whats} onChange={(e) => setWhats(e.target.value)} />
            </label>
            <p className="text-xs text-suave">Dá para entrar no app digitando o WhatsApp (DDD + número) e a senha.</p>
          </div>
          {provisoria && (
            <div className="space-y-2 rounded-2xl bg-painel2 p-4">
              <p className="font-semibold">🔐 Quer criar uma senha só sua? <span className="text-sm font-normal text-suave">(opcional)</span></p>
              <p className="text-sm text-suave">Você entrou com uma senha provisória. Pode trocar agora ou depois, em Minha conta.</p>
              <input type={verSenha ? "text" : "password"} autoComplete="new-password" className="campo" placeholder="Nova senha (mín. 6)" value={senha} onChange={(e) => setSenha(e.target.value)} />
              <input type={verSenha ? "text" : "password"} autoComplete="new-password" className="campo" placeholder="Repita a senha" value={senha2} onChange={(e) => setSenha2(e.target.value)} />
              <label className="flex items-center gap-2 text-xs text-suave"><input type="checkbox" checked={verSenha} onChange={(e) => setVerSenha(e.target.checked)} /> mostrar a senha</label>
            </div>
          )}
          {msg && <p className="text-sm text-alerta" role="alert">{msg}</p>}
          {provisoria ? (
            <div className="grid gap-2">
              <button className="btn w-full" disabled={ocupado || !senha} onClick={() => concluir(true)}>Salvar senha e começar</button>
              <button className="btn-sec w-full" disabled={ocupado} onClick={() => concluir(false)}>Agora não, começar</button>
            </div>
          ) : (
            <button className="btn w-full" disabled={ocupado} onClick={() => concluir(false)}>Começar</button>
          )}
        </div>
      </div>
    </div>
  );
}
