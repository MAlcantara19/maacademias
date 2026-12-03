"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { toast, useMsg } from "@/lib/toast";
import { Esqueleto } from "@/components/Esqueleto";
import { SeletorFoto } from "@/components/RecortarFoto";
import { FichaSaude } from "@/components/FichaSaude";
import { PreferenciasAvisos } from "@/components/PreferenciasAvisos";
import { comprimir } from "@/lib/imagem";
import { mascaraTelefone } from "@/lib/util";
import { IconeGoogle, googleLigado, ligarGoogle } from "@/lib/google";
import { loginParaMostrar, ehEmailWhats } from "@/lib/loginWhats";

const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const PAPEL: Record<string, string> = { admin: "Admin", professor: "Professor(a)", aluno: "Aluno(a)" };

// Fora do componente: se ficasse dentro, os campos perderiam o foco a cada letra
function Bloco({ id, titulo, children }: { id?: string; titulo: string; children: React.ReactNode }) {
  return <section id={id} className="scroll-mt-20 space-y-3 rounded-3xl bg-painel p-4 sm:p-5"><h2 className="text-2xl font-bold">{titulo}</h2>{children}</section>;
}

// Minha conta: os MEUS dados (foto, nome, endereço, saúde), login e senha,
// Google, notificações e as academias em que estou. Vale para todo mundo, admin também.
function MinhaConta() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const router = useRouter();
  const params = useSearchParams();
  const base = `/${ctx.academia.slug}/app`;
  const [p, setP] = useState<any>(null);
  const [login, setLogin] = useState<{ email: string; google: string | null } | null>(null);
  const [academias, setAcademias] = useState<any[]>([]);
  const [msg, setMsg] = useMsg();
  const [salvando, setSalvando] = useState(false);
  const [senha, setSenha] = useState({ nova: "", repete: "", ver: false });
  const [gOk, setGOk] = useState<boolean | null>(null);

  async function carregar() {
    const [{ data: pf }, { data: u }, { data: idt }, { data: vinc }] = await Promise.all([
      sb.from("perfis").select("*").eq("id", ctx.perfil?.id).maybeSingle(),
      sb.auth.getUser(),
      sb.auth.getUserIdentities().catch(() => ({ data: null })) as any,
      sb.from("membros").select("papel, ativo, academias(id, slug, nome, logo_url, cores)").eq("perfil_id", ctx.perfil?.id).eq("ativo", true),
    ]);
    setP(pf ? { ...pf, endereco_detalhe: pf.endereco_detalhe || {} } : null);
    const g = (idt?.identities || []).find((i: any) => i.provider === "google");
    setLogin({ email: u?.user?.email || "", google: g ? g.identity_data?.email || "conta Google" : null });
    const mapa = new Map<string, any>();
    (vinc || []).forEach((v: any) => { if (!v.academias) return; const x = mapa.get(v.academias.slug) || { ...v.academias, papeis: [] as string[] }; x.papeis.push(v.papel); mapa.set(v.academias.slug, x); });
    setAcademias(Array.from(mapa.values()).sort((a, b) => (a.slug === ctx.academia.slug ? -1 : b.slug === ctx.academia.slug ? 1 : a.nome.localeCompare(b.nome))));
  }
  useEffect(() => { if (ctx.perfil?.id) carregar(); googleLigado().then(setGOk); }, []); // eslint-disable-line
  useEffect(() => {
    if (params.get("google") === "ligado") { toast("✅ Google ligado! Da próxima vez, é só tocar em “Entrar com Google”.", { tipo: "ok", ms: 6000 }); router.replace(`${base}/perfil`); }
    const e = params.get("google_erro"); if (e) { setMsg(e); router.replace(`${base}/perfil`); }
    if (location.hash === "#seguranca") setTimeout(() => document.getElementById("seguranca")?.scrollIntoView({ behavior: "smooth" }), 400);
  }, []); // eslint-disable-line

  if (ctx.vendoComo) return <p className="rounded-2xl bg-painel p-4 text-suave">Você está vendo o app como outra pessoa. Saia do “ver como” para mexer na sua conta.</p>;
  if (!p || !login) return <Esqueleto tipo="ficha" />;

  const e = p.endereco_detalhe || {};
  const muda = (k: string, v: any) => setP((x: any) => ({ ...x, [k]: v }));
  const mudaEnd = (k: string, v: any) => setP((x: any) => ({ ...x, endereco_detalhe: { ...(x.endereco_detalhe || {}), [k]: v } }));
  async function buscarCep(cep: string) {
    const d = cep.replace(/\D/g, "");
    if (d.length !== 8) return;
    try {
      const r = await fetch(`https://brasilapi.com.br/api/cep/v1/${d}`);
      if (!r.ok) return;
      const j = await r.json();
      setP((x: any) => ({ ...x, endereco_detalhe: { ...(x.endereco_detalhe || {}), cep: d, rua: j.street || "", bairro: j.neighborhood || "", cidade: j.city || "", uf: j.state || "" } }));
    } catch { /* sem internet: preenche à mão */ }
  }

  async function salvarDados() {
    if (!p.nome?.trim()) return setMsg("O nome é obrigatório.");
    const tel = String(p.telefone || "").replace(/\D/g, "");
    if (tel && (tel.length < 10 || tel.length > 13)) return setMsg("Confira o WhatsApp: DDD + número.");
    setSalvando(true);
    const end = [e.rua && `${e.rua}${e.numero ? `, ${e.numero}` : ""}`, e.complemento, e.bairro, e.cidade && `${e.cidade}${e.uf ? `/${e.uf}` : ""}`, e.cep && `CEP ${e.cep}`].filter(Boolean).join(" - ");
    const { error } = await sb.from("perfis").update({
      nome: p.nome.trim(), apelido: p.apelido?.trim() || null, nascimento: p.nascimento || null, sexo: p.sexo || null,
      telefone: tel ? (tel.length <= 11 ? "55" + tel : tel) : null, email: p.email?.trim() || null,
      endereco_detalhe: e, endereco: end || p.endereco || null,
    }).eq("id", p.id);
    setSalvando(false);
    if (error) return setMsg(error.message);
    toast("Dados salvos ✓", { tipo: "ok" }); router.refresh();
  }
  async function trocarFoto(arq: File) {
    const ext = (arq.name.split(".").pop() || "jpg").toLowerCase();
    const caminho = `${ctx.academia.id}/fotos/${p.id}-${Date.now()}.${ext}`;
    const up = await sb.storage.from("publico").upload(caminho, await comprimir(arq));
    if (up.error) return setMsg("Não foi possível enviar a foto: " + up.error.message);
    const url = sb.storage.from("publico").getPublicUrl(caminho).data.publicUrl;
    const { error } = await sb.from("perfis").update({ foto_url: url }).eq("id", p.id);
    if (error) return setMsg(error.message);
    setP({ ...p, foto_url: url }); toast("Foto nova ✓", { tipo: "ok" }); router.refresh();
  }
  async function salvarSenha() {
    if (senha.nova.length < 6) return setMsg("A senha precisa ter pelo menos 6 caracteres.");
    if (senha.nova !== senha.repete) return setMsg("As duas senhas não são iguais.");
    setSalvando(true);
    const { error } = await sb.auth.updateUser({ password: senha.nova });
    if (error) { setSalvando(false); return setMsg(/different from the old/i.test(error.message) ? "A senha nova precisa ser diferente da atual." : "Não deu para trocar: " + error.message); }
    const r = await sb.rpc("marcar_boas_vindas", { p_senha_trocada: true });
    if (r.error) await sb.rpc("marcar_boas_vindas");
    setSalvando(false); setSenha({ nova: "", repete: "", ver: false });
    setP({ ...p, trocar_senha: false });
    try { localStorage.removeItem("ma_adiar_senha"); } catch { /* */ }
    toast("🔐 Senha nova salva!", { tipo: "ok" }); router.refresh();
  }

  const aluno = ctx.meusAlunos.find((m: any) => m.eu);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="flex flex-col items-center gap-3 rounded-3xl bg-painel p-5 text-center sm:flex-row sm:text-left">
        {p.foto_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={p.foto_url} alt="" className="h-28 w-28 shrink-0 rounded-full object-cover ring-4" style={{ ["--tw-ring-color" as any]: "var(--cor)" }} />
          : <span className="flex h-28 w-28 shrink-0 items-center justify-center rounded-full bg-painel2 text-5xl">🥋</span>}
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-3xl font-extrabold">{p.apelido || p.nome}</h1>
          <p className="text-sm text-suave">Login: <b className="text-texto">{loginParaMostrar(login.email) || "—"}</b>{ehEmailWhats(login.email) ? " (WhatsApp)" : ""}{login.google ? " · Google ligado ✓" : ""}</p>
          <p className="flex flex-wrap justify-center gap-1.5 sm:justify-start">{ctx.papeis.map((x) => <span key={x} className="chip text-xs">{PAPEL[x] || "Responsável"}</span>)}</p>
          <SeletorFoto rotulo="📷 Trocar foto" onPronto={trocarFoto} />
        </div>
      </section>
      {msg && <p className="rounded-xl bg-painel p-3 text-sm text-alerta" role="alert">{msg}</p>}

      <Bloco titulo="👤 Meus dados">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2"><span className="rotulo">Nome completo</span><input className="campo" value={p.nome || ""} onChange={(x) => muda("nome", x.target.value)} autoComplete="name" /></label>
          <label><span className="rotulo">Apelido (como te chamam no tatame)</span><input className="campo" value={p.apelido || ""} onChange={(x) => muda("apelido", x.target.value)} /></label>
          <label><span className="rotulo">Nascimento</span><input className="campo" type="date" value={p.nascimento || ""} onChange={(x) => muda("nascimento", x.target.value)} autoComplete="bday" /></label>
          <label><span className="rotulo">Sexo</span><select className="campo" value={p.sexo || ""} onChange={(x) => muda("sexo", x.target.value)}><option value="">—</option><option value="M">Masculino</option><option value="F">Feminino</option></select></label>
          <label><span className="rotulo">WhatsApp</span><input className="campo" type="tel" inputMode="tel" placeholder="(24) 99999-9999" value={mascaraTelefone(p.telefone)} onChange={(x) => muda("telefone", x.target.value.replace(/\D/g, ""))} autoComplete="tel" /></label>
          <label className="sm:col-span-2"><span className="rotulo">E-mail de contato (opcional)</span><input className="campo" type="email" value={p.email || ""} onChange={(x) => muda("email", x.target.value)} autoComplete="email" /></label>
        </div>
        <p className="rotulo pt-1">Endereço</p>
        <div className="grid grid-cols-6 gap-2">
          <input className="campo col-span-3 sm:col-span-2" inputMode="numeric" placeholder="CEP" value={e.cep || ""} onChange={(x) => { mudaEnd("cep", x.target.value); buscarCep(x.target.value); }} autoComplete="postal-code" />
          <input className="campo col-span-6 sm:col-span-4" placeholder="Rua" value={e.rua || ""} onChange={(x) => mudaEnd("rua", x.target.value)} autoComplete="address-line1" />
          <input className="campo col-span-2" placeholder="Número" value={e.numero || ""} onChange={(x) => mudaEnd("numero", x.target.value)} />
          <input className="campo col-span-4" placeholder="Complemento" value={e.complemento || ""} onChange={(x) => mudaEnd("complemento", x.target.value)} />
          <input className="campo col-span-6 sm:col-span-2" placeholder="Bairro" value={e.bairro || ""} onChange={(x) => mudaEnd("bairro", x.target.value)} />
          <input className="campo col-span-4 sm:col-span-3" placeholder="Cidade" value={e.cidade || ""} onChange={(x) => mudaEnd("cidade", x.target.value)} />
          <select className="campo col-span-2 sm:col-span-1" value={e.uf || ""} onChange={(x) => mudaEnd("uf", x.target.value)} aria-label="UF"><option value="">UF</option>{UFS.map((u) => <option key={u}>{u}</option>)}</select>
        </div>
        {!e.rua && p.endereco && <p className="text-xs text-suave">Endereço anterior: {p.endereco}</p>}
        <button className="btn w-full sm:w-auto" disabled={salvando} onClick={salvarDados}>{salvando ? "Salvando…" : "Salvar meus dados"}</button>
      </Bloco>

      <Bloco titulo="❤️ Saúde e contato de emergência">
        <FichaSaude perfilId={p.id} podeEditar academiaId={ctx.academia.id} />
      </Bloco>

      <Bloco id="seguranca" titulo="🔐 Login e segurança">
        <div className="space-y-2 rounded-2xl bg-painel2 p-3 text-sm">
          <p>📱 <b>{ehEmailWhats(login.email) ? "Entrar com o WhatsApp" : "Entrar com e-mail"}</b>: {loginParaMostrar(login.email)} + sua senha.{p.telefone && !ehEmailWhats(login.email) ? " Também dá para digitar o WhatsApp no lugar do e-mail." : ""}</p>
          <p className="text-xs text-suave">Neste aparelho você fica conectado até tocar em “Sair” (não precisa entrar toda vez).</p>
        </div>
        <div className={`space-y-2 rounded-2xl p-3 ${p.trocar_senha ? "border-2 border-alerta/60" : "bg-painel2"}`}>
          <p className="font-semibold">{p.trocar_senha ? "⚠️ Atualização de senha pendente" : "Trocar a senha"}</p>
          {p.trocar_senha && <p className="text-sm text-suave">Você ainda usa a senha provisória que recebeu. Crie uma só sua (não é obrigatório).</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <input className="campo" type={senha.ver ? "text" : "password"} autoComplete="new-password" placeholder="Senha nova (mín. 6)" value={senha.nova} onChange={(x) => setSenha({ ...senha, nova: x.target.value })} />
            <input className="campo" type={senha.ver ? "text" : "password"} autoComplete="new-password" placeholder="Repita a senha" value={senha.repete} onChange={(x) => setSenha({ ...senha, repete: x.target.value })} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn" disabled={salvando || !senha.nova} onClick={salvarSenha}>Salvar senha</button>
            <label className="flex items-center gap-2 text-sm text-suave"><input type="checkbox" checked={senha.ver} onChange={(x) => setSenha({ ...senha, ver: x.target.checked })} /> mostrar</label>
          </div>
        </div>
        {gOk !== false && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-painel2 p-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white shadow"><IconeGoogle /></span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{login.google ? "Google ligado ✓" : "Ligar a conta Google"}</p>
              <p className="text-sm text-suave">{login.google ? `Você também entra com ${login.google}, com um toque.` : "Mais seguro, fácil, prático e rápido: entra com um toque, sem senha. O WhatsApp continua valendo."}</p>
            </div>
            {!login.google && (
              <button className="flex items-center gap-2 rounded-xl px-4 py-2 font-semibold shadow" style={{ background: "#fff", color: "#1f1f1f" }}
                onClick={async () => { setMsg(""); const er = await ligarGoogle(sb, `${base}/perfil?google=ligado`); if (er) setMsg(er); }}>
                <IconeGoogle /> Ligar
              </button>
            )}
          </div>
        )}
      </Bloco>

      <Bloco titulo="🏠 Minhas academias">
        <ul className="grid gap-2 sm:grid-cols-2">
          {academias.map((a) => {
            const aqui = a.slug === ctx.academia.slug;
            return (
              <li key={a.slug}>
                <Link href={`/${a.slug}/app`} className={`flex items-center gap-3 rounded-2xl p-3 ${aqui ? "ring-2" : "bg-painel2"}`} style={aqui ? { ["--tw-ring-color" as any]: "var(--cor)" } : undefined}>
                  {a.logo_url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={a.logo_url} alt="" className="h-11 w-11 shrink-0 rounded-xl bg-white object-contain p-1" />
                    : <span className="h-11 w-11 shrink-0 rounded-xl" style={{ background: a.cores?.primaria || "var(--cor)" }} />}
                  <span className="min-w-0 flex-1"><b className="block truncate">{a.nome}</b><span className="text-xs text-suave">{a.papeis.map((x: string) => PAPEL[x] || x).join(" · ")}{aqui ? " · você está aqui" : ""}</span></span>
                  {!aqui && <span aria-hidden>→</span>}
                </Link>
              </li>
            );
          })}
        </ul>
        {academias.length > 1 && <p className="text-xs text-suave">Ao entrar, o app pergunta qual academia abrir. Para trocar, toque na academia acima (ou no menu Mais).</p>}
      </Bloco>

      {aluno && (
        <Bloco titulo={`🥋 Na ${ctx.academia.nome}`}>
          <div className="flex flex-wrap gap-2">
            <Link className="btn-sec" href={`${base}/alunos/${aluno.id}`}>📅 Minha ficha: frequência e faixas</Link>
            <Link className="btn-sec" href={`${base}/alunos/${aluno.id}/cadastro`}>🗂️ Cadastro completo (documentos)</Link>
            <Link className="btn-sec" href={`${base}/carteirinha`}>🪪 Carteirinha</Link>
          </div>
        </Bloco>
      )}

      <Bloco titulo="🔔 O que avisar no celular">
        <PreferenciasAvisos perfilId={p.id} equipe={ctx.equipe} />
      </Bloco>
    </div>
  );
}

export default function Pagina() { return <Suspense><MinhaConta /></Suspense>; }
