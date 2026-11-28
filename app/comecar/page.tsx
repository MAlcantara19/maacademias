"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabaseNavegador } from "@/lib/supabase/client";
import { IconeGoogle, entrarComGoogle, googleLigado } from "@/lib/google";
import { MODELOS } from "@/components/ComecoRapido";

// Comece grátis: a pessoa entra (Google ou e-mail), cria a academia e usa
// 14 dias o plano Completo. Depois o MA libera (ou dá mais uns dias).
function Comecar() {
  const sb = supabaseNavegador();
  const router = useRouter();
  const params = useSearchParams();
  const [sessao, setSessao] = useState<any>(undefined);
  const [google, setGoogle] = useState<boolean | null>(null);
  const [conta, setConta] = useState({ email: "", senha: "", modo: "" as "" | "nova" | "tenho" });
  const [f, setF] = useState({ nome: "", cidade: "", whatsapp: "", tipo: "academia", modalidade: "" });
  const [msg, setMsg] = useState("");
  const [indo, setIndo] = useState(false);

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSessao(data.session));
    googleLigado().then(setGoogle);
    if (params.get("erro")) setMsg(params.get("erro") || "");
  }, []); // eslint-disable-line

  async function comGoogle() {
    setMsg("");
    const e = await entrarComGoogle(sb, "/comecar");
    if (e) setMsg(e);
  }
  async function comEmail(e: React.FormEvent) {
    e.preventDefault();
    setIndo(true); setMsg("");
    if (conta.modo === "nova") {
      const { data, error } = await sb.auth.signUp({ email: conta.email.trim(), password: conta.senha, options: { emailRedirectTo: `${location.origin}/comecar` } });
      setIndo(false);
      if (error) return setMsg(error.message.includes("already") ? "Esse e-mail já tem conta. Toque em “Já tenho conta”." : error.message);
      if (data.session) return setSessao(data.session);
      return setMsg("Conta criada! Abra o link que chegou no seu e-mail (veja o spam) para confirmar. Ele te traz de volta para cá.");
    }
    const { data, error } = await sb.auth.signInWithPassword({ email: conta.email.trim(), password: conta.senha });
    setIndo(false);
    if (error) return setMsg(error.message.includes("Invalid") ? "E-mail ou senha incorretos." : error.message);
    setSessao(data.session);
  }
  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setIndo(true); setMsg("");
    const m = MODELOS.find((x) => x.nome === f.modalidade);
    const { data, error } = await sb.rpc("criar_minha_academia", {
      p_nome: f.nome, p_cidade: f.cidade, p_whatsapp: f.whatsapp, p_tipo: f.tipo,
      p_modalidade: m ? { nome: m.nome, icone: m.icone, cor: m.cor, graduacoes: m.faixas, cores: m.cores } : null,
    });
    if (error) { setIndo(false); return setMsg(error.message.includes("criar_minha_academia") ? "O cadastro de academias está em manutenção. Tente mais tarde ou fale com o suporte." : error.message); }
    router.replace(`/${data}/app`); router.refresh();
  }
  async function sair() { await sb.auth.signOut({ scope: "local" }); setSessao(null); }

  const muda = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 px-5 py-10">
      <Link href="/" className="text-sm text-suave">← MA Academias</Link>
      <div>
        <h1 className="text-5xl font-extrabold">Teste grátis por 14 dias</h1>
        <p className="mt-2 text-suave">Crie o app da sua academia agora. Chamada por voz, alunos, mensalidades com Pix, campeonatos e a página da academia. Sem cartão de crédito.</p>
      </div>
      <ul className="grid gap-1.5 text-sm">
        <li>✅ Plano Completo liberado no teste</li>
        <li>✅ Depois, R$ 19,99 (Básico) ou R$ 69,99 (Completo) por mês. <Link href="/planos" className="underline">Ver planos</Link></li>
        <li>✅ Seus dados ficam com você: dá para baixar tudo em planilha</li>
      </ul>

      {sessao === undefined ? <p className="text-suave">Carregando…</p> : !sessao ? (
        <section className="space-y-3 rounded-2xl bg-painel p-4">
          <p className="font-semibold">1. Entre com a sua conta</p>
          {google !== false && (
            <button className="flex w-full items-center justify-center gap-3 rounded-xl text-base font-semibold shadow-lg" style={{ background: "#ffffff", color: "#1f1f1f", padding: "0.85rem 1rem" }} onClick={comGoogle}>
              <IconeGoogle /> Continuar com Google
            </button>
          )}
          {!conta.modo ? (
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-sec text-sm" onClick={() => setConta({ ...conta, modo: "nova" })}>Criar com e-mail</button>
              <button className="btn-sec text-sm" onClick={() => setConta({ ...conta, modo: "tenho" })}>Já tenho conta</button>
            </div>
          ) : (
            <form onSubmit={comEmail} className="space-y-2">
              <input className="campo" type="email" required autoComplete="username" placeholder="Seu e-mail" value={conta.email} onChange={(e) => setConta({ ...conta, email: e.target.value })} />
              <input className="campo" type="password" required minLength={6} autoComplete={conta.modo === "nova" ? "new-password" : "current-password"} placeholder={conta.modo === "nova" ? "Crie uma senha (mín. 6)" : "Sua senha"} value={conta.senha} onChange={(e) => setConta({ ...conta, senha: e.target.value })} />
              <button className="btn w-full" disabled={indo}>{indo ? "Aguarde…" : conta.modo === "nova" ? "Criar conta" : "Entrar"}</button>
              <button type="button" className="w-full text-sm text-suave underline" onClick={() => setConta({ ...conta, modo: conta.modo === "nova" ? "tenho" : "nova" })}>{conta.modo === "nova" ? "Já tenho conta" : "Criar conta nova"}</button>
            </form>
          )}
        </section>
      ) : (
        <form onSubmit={criar} className="space-y-3 rounded-2xl bg-painel p-4">
          <p className="font-semibold">2. Sua academia</p>
          <p className="text-xs text-suave">Entrando como {sessao.user?.email}. <button type="button" className="underline" onClick={sair}>Trocar</button></p>
          <input className="campo" required placeholder="Nome da academia" value={f.nome} onChange={(e) => muda("nome", e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <input className="campo" required placeholder="Cidade" value={f.cidade} onChange={(e) => muda("cidade", e.target.value)} />
            <input className="campo" required type="tel" inputMode="tel" placeholder="WhatsApp com DDD" value={f.whatsapp} onChange={(e) => muda("whatsapp", e.target.value)} />
          </div>
          <div className="flex gap-2">
            {[["academia", "🥋 Academia"], ["projeto_social", "🤝 Projeto social"]].map(([k, v]) => (
              <button key={k} type="button" className="chip py-2" onClick={() => muda("tipo", k)}
                style={f.tipo === k ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>{v}</button>
            ))}
          </div>
          <div>
            <p className="rotulo">Modalidade principal (dá para pôr outras depois)</p>
            <div className="flex flex-wrap gap-2">
              {MODELOS.map((m) => (
                <button key={m.nome} type="button" className="chip py-2" onClick={() => muda("modalidade", f.modalidade === m.nome ? "" : m.nome)}
                  style={f.modalidade === m.nome ? { background: m.cor, borderColor: m.cor, color: "#fff" } : {}}>{m.icone} {m.nome}</button>
              ))}
            </div>
          </div>
          <button className="btn w-full" disabled={indo}>{indo ? "Criando…" : "Criar minha academia"}</button>
          <p className="text-xs text-suave">Ao criar, você concorda com os <a className="underline" href="/termos">Termos de Uso</a> e a <a className="underline" href="/privacidade">Política de Privacidade</a>.</p>
        </form>
      )}
      {msg && <p className="text-sm text-alerta" role="status">{msg}</p>}
    </main>
  );
}

export default function Pagina() {
  return <Suspense><Comecar /></Suspense>;
}
