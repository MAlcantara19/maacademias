"use client";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { criarLogin } from "@/lib/criarLogin";
import { gerarNovaSenha } from "@/lib/novaSenha";
import { AcessoPronto, gerarConvite, type Acesso } from "@/components/AcessoPronto";
import { digitosWhats, loginLegivel, senhaProvisoria, whatsValido } from "@/lib/loginWhats";
import { dataHoraBR } from "@/lib/util";

// Master → academia: quem é o dono (admin), se já tem login, e o acesso pelo WhatsApp
// (criar login, nova senha ou um dono novo), sempre com a mensagem pronta.
export function DonoAcesso({ academia }: { academia: { id: string; nome: string } }) {
  const sb = supabaseNavegador();
  const [admins, setAdmins] = useState<any[] | null>(null);
  const [form, setForm] = useState<Record<string, { tel: string; senha: string }>>({});
  const [novo, setNovo] = useState<{ nome: string; tel: string; senha: string } | null>(null);
  const [acesso, setAcesso] = useState<Acesso | null>(null);
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function carregar() {
    const { data } = await sb.from("membros").select("id, perfil_id, perfis(id, nome, apelido, telefone, email, user_id, ultimo_acesso)")
      .eq("academia_id", academia.id).eq("papel", "admin").eq("ativo", true);
    setAdmins(data || []);
  }
  useEffect(() => { carregar(); }, [academia.id]); // eslint-disable-line

  const campo = (pid: string, tel?: string | null) => form[pid] || { tel: tel ? loginLegivel(tel) : "", senha: "" };

  async function criarAcesso(p: any) {
    const f = campo(p.id, p.telefone);
    if (!whatsValido(f.tel)) return setMsg("Confira o WhatsApp: DDD + número (ex.: 24 99292-4519).");
    setOcupado(true); setMsg("");
    const r = await criarLogin(sb, p.id, f.senha.trim() || undefined, f.tel);
    const conv = r.erro ? {} : await gerarConvite(sb, p.id, academia.id);
    setOcupado(false);
    if (r.erro) return setMsg(r.erro);
    setAcesso({ dono: true, nome: p.nome, telefone: f.tel, academia: academia.nome, email: r.email, senha: r.senha, convite: (conv as any).codigo });
    carregar();
  }
  async function novaSenha(p: any) {
    setOcupado(true); setMsg("");
    const r = await gerarNovaSenha(sb, p.id, { enviar: false, telefone: p.telefone, academia: academia.nome });
    setOcupado(false);
    if (r.erro) return setMsg(r.erro);
    setAcesso({ dono: true, nome: p.nome, telefone: p.telefone, academia: academia.nome, email: r.email, senha: r.senha });
  }
  async function adicionarDono() {
    if (!novo?.nome.trim()) return setMsg("Escreva o nome do dono.");
    if (!whatsValido(novo.tel)) return setMsg("Confira o WhatsApp: DDD + número (ex.: 24 99292-4519).");
    if (novo.senha && novo.senha.trim().length < 6) return setMsg("A senha precisa ter pelo menos 6 caracteres.");
    setOcupado(true); setMsg("");
    const dig = digitosWhats(novo.tel);
    const { data: achados } = await sb.from("perfis").select("id, user_id, nome, telefone").ilike("telefone", `%${dig.slice(-4)}`).limit(50);
    const existente = (achados || []).find((p: any) => digitosWhats(p.telefone).slice(-9) === dig.slice(-9));
    let perfilId = existente?.id;
    if (!perfilId) {
      perfilId = crypto.randomUUID();
      const { error } = await sb.from("perfis").insert({ id: perfilId, nome: novo.nome.trim(), telefone: "55" + dig });
      if (error) { setOcupado(false); return setMsg(error.message); }
    }
    const { error: e2 } = await sb.from("membros").insert({ academia_id: academia.id, perfil_id: perfilId, papel: "admin" });
    if (e2 && !e2.message.includes("duplicate")) { setOcupado(false); return setMsg(e2.message); }
    if (existente?.user_id) {
      setOcupado(false); setNovo(null); carregar();
      return setMsg(`${existente.nome} já tem login: agora também é admin de ${academia.nome}.`);
    }
    const r = await criarLogin(sb, perfilId, novo.senha.trim() || undefined, novo.tel);
    const conv = await gerarConvite(sb, perfilId, academia.id);
    setOcupado(false);
    setAcesso({ dono: true, nome: novo.nome.trim(), telefone: novo.tel, academia: academia.nome, email: r.email, senha: r.senha, convite: conv.codigo, erro: r.erro });
    setNovo(null); carregar();
  }

  return (
    <section className="space-y-3 rounded-2xl bg-painel p-4">
      <h2 className="text-xl font-bold">👤 Dono e acesso</h2>
      {acesso && <AcessoPronto acesso={acesso} onFechar={() => setAcesso(null)} />}
      {admins === null ? <p className="text-sm text-suave">Carregando…</p> : !admins.length && <p className="text-sm text-alerta">Esta academia ainda não tem admin.</p>}
      <ul className="space-y-2">
        {(admins || []).map((m) => {
          const p = m.perfis || {};
          const f = campo(p.id, p.telefone);
          return (
            <li key={m.id} className="space-y-2 rounded-xl bg-painel2 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span><b>{p.nome}</b>{p.telefone ? <span className="text-suave"> · {loginLegivel(p.telefone)}</span> : null}</span>
                {p.user_id
                  ? <span className="chip text-xs">✓ tem login{p.ultimo_acesso ? ` · entrou ${dataHoraBR(p.ultimo_acesso)}` : " · ainda não entrou"}</span>
                  : <span className="chip text-xs text-alerta">🔑 sem login</span>}
              </div>
              {p.user_id ? (
                <button className="btn-sec px-3 py-1.5 text-xs" disabled={ocupado} onClick={() => novaSenha(p)}>🔑 Gerar nova senha e mensagem</button>
              ) : (
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <input className="campo py-1.5 text-sm" type="tel" inputMode="tel" placeholder="WhatsApp (login)" value={f.tel} onChange={(e) => setForm({ ...form, [p.id]: { ...f, tel: e.target.value } })} />
                  <div className="flex gap-1">
                    <input className="campo min-w-0 flex-1 py-1.5 text-sm" placeholder="Senha (vazio = gera)" value={f.senha} autoComplete="off" onChange={(e) => setForm({ ...form, [p.id]: { ...f, senha: e.target.value } })} />
                    <button type="button" className="btn-sec px-2 py-1 text-sm" title="Gerar senha" onClick={() => setForm({ ...form, [p.id]: { ...f, senha: senhaProvisoria(p.nome) } })}>🎲</button>
                  </div>
                  <button className="btn px-3 py-1.5 text-sm" disabled={ocupado} onClick={() => criarAcesso(p)}>📱 Criar acesso</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {novo ? (
        <div className="grid gap-2 rounded-xl border border-linha p-3 sm:grid-cols-2">
          <input className="campo" placeholder="Nome do dono" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
          <input className="campo" type="tel" inputMode="tel" placeholder="WhatsApp — vira o login (24 99292-4519)" value={novo.tel} onChange={(e) => setNovo({ ...novo, tel: e.target.value })} />
          <div className="flex gap-2">
            <input className="campo min-w-0 flex-1" placeholder="Senha (vazio = gera)" value={novo.senha} autoComplete="off" onChange={(e) => setNovo({ ...novo, senha: e.target.value })} />
            <button type="button" className="btn-sec px-3" title="Gerar senha" onClick={() => setNovo({ ...novo, senha: senhaProvisoria(novo.nome) })}>🎲</button>
          </div>
          <div className="flex gap-2"><button className="btn flex-1" disabled={ocupado} onClick={adicionarDono}>Adicionar dono</button><button className="btn-sec" onClick={() => setNovo(null)}>Cancelar</button></div>
        </div>
      ) : (
        <button className="btn-sec text-sm" onClick={() => setNovo({ nome: "", tel: "", senha: "" })}>➕ Adicionar dono (admin)</button>
      )}
      {msg && <p className="text-sm text-alerta" role="status">{msg}</p>}
      <p className="text-xs text-suave">Login = WhatsApp com DDD, sem o +55 (ex.: 24 99292-4519). Ninguém precisa de e-mail. Ao entrar, aparece “atualização de senha pendente”, que a pessoa pode deixar para depois.</p>
    </section>
  );
}
