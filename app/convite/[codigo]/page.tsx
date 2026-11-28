"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseNavegador } from "@/lib/supabase/client";
import { IconeGoogle, entrarComGoogle, googleLigado } from "@/lib/google";
import { salvarContaAtual, marcarSessao } from "@/lib/contasSalvas";

const PAPEL: Record<string, string> = { admin: "admin", professor: "professor(a)", aluno: "aluno(a)", responsavel: "responsável" };

// Convite por link: a academia cadastrou só o nome. A pessoa confirma que é ela,
// entra com o Google (ou cria e-mail e senha) e o login fica ligado ao cadastro.
export default function Convite({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = use(params);
  const sb = supabaseNavegador();
  const router = useRouter();
  const [c, setC] = useState<any>(undefined);
  const [sessao, setSessao] = useState<any>(null);
  const [modo, setModo] = useState<"" | "nova" | "tenho">("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [msg, setMsg] = useState("");
  const [indo, setIndo] = useState(false);
  const [google, setGoogle] = useState<boolean | null>(null);
  useEffect(() => { googleLigado().then((v) => { setGoogle(v); if (!v) setModo((m) => m || "nova"); }); }, []);

  useEffect(() => {
    sb.rpc("ver_convite", { p_codigo: codigo }).then(({ data }) => setC(data || null));
    sb.auth.getSession().then(({ data }) => setSessao(data.session));
  }, [codigo]); // eslint-disable-line

  async function aceitar() {
    setIndo(true); setMsg("");
    const { data, error } = await sb.rpc("aceitar_convite", { p_codigo: codigo });
    if (error) { setIndo(false); return setMsg(error.message); }
    try { marcarSessao(true, (await sb.auth.getUser()).data.user?.email || ""); await salvarContaAtual(sb, {}, true); } catch { /* */ }
    router.replace(`/${data}/app`); router.refresh();
  }
  async function comGoogle() {
    setMsg("");
    const e = await entrarComGoogle(sb, `/convite/${codigo}`);
    if (e) setMsg(e);
  }
  async function comEmail(e: React.FormEvent) {
    e.preventDefault();
    setIndo(true); setMsg("");
    if (modo === "nova") {
      const r = await fetch("/api/convite-conta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigo, email, senha }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setIndo(false); if (j.ja) setModo("tenho"); return setMsg(j.erro || "Não deu certo."); }
    }
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: senha });
    if (error) { setIndo(false); return setMsg(error.message.includes("Invalid") ? "E-mail ou senha incorretos." : error.message); }
    await aceitar();
  }
  async function sair() { await sb.auth.signOut({ scope: "local" }); setSessao(null); }

  if (c === undefined) return <main className="flex min-h-dvh items-center justify-center text-suave">Abrindo o convite…</main>;
  const cor = c?.cor || "#7c3aed";
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-5 px-5 py-10" style={{ ["--cor" as any]: cor }}>
      {!c ? (
        <>
          <h1 className="text-4xl font-extrabold">Convite não encontrado</h1>
          <p className="text-suave">Confira o link ou peça um novo para a academia.</p>
          <Link href="/login" className="btn">Ir para o login</Link>
        </>
      ) : !c.valido ? (
        <>
          <h1 className="text-4xl font-extrabold">{c.usado ? "Convite já usado" : "Convite vencido"}</h1>
          <p className="text-suave">{c.usado ? "Esse acesso já foi ativado. É só entrar." : "Peça um novo convite para a academia."}</p>
          <Link href="/login" className="btn">Entrar</Link>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            {c.logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.logo} alt="" className="h-14 w-14 rounded-xl object-contain" />
            )}
            <p className="text-lg font-semibold">{c.academia}</p>
          </div>
          <div>
            <h1 className="text-4xl font-extrabold">Olá, {String(c.nome || "").split(" ")[0]}! 👋</h1>
            <p className="mt-1 text-suave">
              Você foi cadastrado(a) como <b className="text-texto">{(c.papeis || []).map((p: string) => PAPEL[p] || p).join(" e ")}</b>{(c.dependentes || []).length ? <> de <b className="text-texto">{c.dependentes.join(", ")}</b></> : null} na {c.academia}.
              Confirme que é você e escolha como vai entrar.
            </p>
          </div>
          <p className="rounded-xl bg-painel p-3 text-sm">É você, <b>{c.nome}</b>? Se não for, feche esta página e avise a academia.</p>

          {sessao ? (
            <div className="space-y-2">
              <p className="text-sm text-suave">Você está entrando como <b className="text-texto">{sessao.user?.email}</b>.</p>
              <button className="btn w-full" disabled={indo} onClick={aceitar}>{indo ? "Ativando…" : "Sou eu: ativar meu acesso"}</button>
              <button className="w-full text-sm text-suave underline" onClick={sair}>Usar outra conta</button>
            </div>
          ) : (
            <div className="space-y-3">
              {google !== false && (<>
                <button className="flex w-full items-center justify-center gap-3 rounded-xl text-base font-semibold shadow-lg" style={{ background: "#ffffff", color: "#1f1f1f", padding: "0.85rem 1rem" }} onClick={comGoogle}><IconeGoogle /> Entrar com Google</button>
                <p className="flex items-center gap-3 text-xs text-suave"><span className="h-px flex-1 bg-linha" />ou<span className="h-px flex-1 bg-linha" /></p>
              </>)}
              {!modo ? (
                <div className="grid grid-cols-2 gap-2">
                  <button className="btn-sec text-sm" onClick={() => setModo("nova")}>Criar com e-mail e senha</button>
                  <button className="btn-sec text-sm" onClick={() => setModo("tenho")}>Já tenho conta</button>
                </div>
              ) : (
                <form onSubmit={comEmail} className="space-y-2">
                  <input className="campo" type="email" required autoComplete="username" placeholder="Seu e-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
                  <input className="campo" type="password" required minLength={6} autoComplete={modo === "nova" ? "new-password" : "current-password"} placeholder={modo === "nova" ? "Crie uma senha (mín. 6)" : "Sua senha"} value={senha} onChange={(e) => setSenha(e.target.value)} />
                  <button className="btn w-full" disabled={indo}>{indo ? "Aguarde…" : modo === "nova" ? "Criar e ativar" : "Entrar e ativar"}</button>
                  <button type="button" className="w-full text-sm text-suave underline" onClick={() => setModo(modo === "nova" ? "tenho" : "nova")}>{modo === "nova" ? "Já tenho conta" : "Criar conta nova"}</button>
                </form>
              )}
            </div>
          )}
          {msg && <p className="text-sm text-alerta" role="status">{msg}</p>}
        </>
      )}
    </main>
  );
}
