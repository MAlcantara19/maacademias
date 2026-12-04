"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseNavegador } from "@/lib/supabase/client";
import { Faixa } from "@/components/Faixa";
import { dataHoraBR, dinheiro } from "@/lib/util";
import { PLANOS_ESCOLHA, PRECO_PLANO, ROTULO_PLANO, precoBR } from "@/lib/planos";
import { GuiaPlanos } from "@/components/GuiaPlanos";
import { AcessoPronto, gerarConvite, type Acesso } from "@/components/AcessoPronto";
import { TestesMaster } from "@/components/TestesMaster";
import { criarLogin } from "@/lib/criarLogin";
import { digitosWhats, loginLegivel, senhaProvisoria, whatsValido } from "@/lib/loginWhats";
import { PainelEntrega } from "@/components/PainelEntrega";
import { EditorPlataforma } from "@/components/EditorPlataforma";
import { AvisarNovidade, BackupGeral, DataPilotos, ErrosAbertos, ModoManutencao, SaudeAcademias, StatusIntegracoes, UsoSupabase, VersaoBanco } from "@/components/PainelSistema";

// Painel do dono da plataforma: todas as academias, números, calendário geral
// e o que cada academia paga para você.
export default function Master() {
  const sb = supabaseNavegador();
  const router = useRouter();
  const [ok, setOk] = useState<boolean | null>(null);
  const [lista, setLista] = useState<any[]>([]);
  const [extra, setExtra] = useState<Record<string, any>>({});
  const [agenda, setAgenda] = useState<any[]>([]);
  const [nova, setNova] = useState<any>(null);
  const [resetando, setResetando] = useState(false);
  const [msg, setMsg] = useState("");
  const [acesso, setAcesso] = useState<Acesso | null>(null);
  const [aba, setAba] = useState<"resumo" | "academias" | "sistema">("resumo");
  const [busca, setBusca] = useState("");
  const [verPilotos, setVerPilotos] = useState(false);
  // a aba fica no endereço (#academias), assim o "voltar" e o recarregar mantêm onde você estava
  useEffect(() => {
    const ler = () => { const h = location.hash.slice(1); if (h === "academias" || h === "sistema" || h === "resumo") setAba(h); };
    ler(); window.addEventListener("hashchange", ler);
    return () => window.removeEventListener("hashchange", ler);
  }, []);
  const irPara = (a: typeof aba) => { setAba(a); history.replaceState(null, "", `#${a}`); window.scrollTo({ top: 0 }); };

  async function carregar() {
    const { data: m } = await sb.rpc("sou_master");
    setOk(!!m);
    if (!m) return;
    const [{ data: r }, { data: ac }, { data: cal }] = await Promise.all([
      sb.rpc("resumo_master"),
      sb.from("academias").select("*"), // inclui as chavinhas (recursos) quando o banco já tiver
      sb.rpc("calendario_master", { p_dias: 45 }),
    ]);
    setLista(r || []);
    setExtra(Object.fromEntries((ac || []).map((a: any) => [a.id, a])));
    setAgenda(cal || []);
  }
  useEffect(() => { carregar(); }, []); // eslint-disable-line

  const slugDe = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  async function criar() {
    if (!nova?.nome) return setMsg("Dê um nome para a academia.");
    const tel = String(nova.admin_tel || "").trim();
    if (tel && !whatsValido(tel)) return setMsg("Confira o WhatsApp do dono: DDD + número (ex.: 24 99292-4519).");
    if (nova.admin_senha && String(nova.admin_senha).trim().length < 6) return setMsg("A senha precisa ter pelo menos 6 caracteres (ou deixe vazio para gerar).");
    const id = crypto.randomUUID();
    const { error } = await sb.from("academias").insert({
      id, nome: nova.nome, slug: nova.slug || slugDe(nova.nome), cidade: nova.cidade || null, tipo: nova.tipo || "academia",
      plano: nova.tipo === "projeto_social" ? "social" : nova.plano || "base",
      whatsapp: nova.whatsapp || (tel ? "55" + digitosWhats(tel) : null), cores: { primaria: nova.cor || "#7c3aed" }, no_diretorio: true,
    });
    if (error) return setMsg(error.message.includes("duplicate") ? "Já existe uma academia com esse endereço." : error.message);
    // Dono (admin): login = WhatsApp (DDD + número) e a senha daqui (ou gerada). E-mail é opcional.
    let novoAcesso: Acesso | null = null;
    if (nova.admin_nome?.trim() || nova.admin_email?.trim() || tel) {
      const email = nova.admin_email?.trim().toLowerCase() || null;
      // já tem cadastro? (pelo e-mail ou pelo WhatsApp)
      let existente: any = null;
      if (email) existente = (await sb.from("perfis").select("id, user_id, nome").ilike("email", email).limit(1)).data?.[0] || null;
      if (!existente && tel) {
        const dig = digitosWhats(tel);
        const { data } = await sb.from("perfis").select("id, user_id, nome, telefone").ilike("telefone", `%${dig.slice(-4)}`).limit(50);
        existente = (data || []).find((p: any) => digitosWhats(p.telefone).slice(-9) === dig.slice(-9)) || null;
      }
      let perfilId = existente?.id;
      if (!perfilId) {
        perfilId = crypto.randomUUID();
        await sb.from("perfis").insert({ id: perfilId, nome: nova.admin_nome?.trim() || email || loginLegivel(tel), email, telefone: tel ? "55" + digitosWhats(tel) : null });
      }
      await sb.from("membros").insert({ academia_id: id, perfil_id: perfilId, papel: "admin" });
      const nomeDono = nova.admin_nome?.trim() || existente?.nome || email || "";
      if (!existente?.user_id) {
        const conv = await gerarConvite(sb, perfilId, id);
        const login: any = email || tel ? await criarLogin(sb, perfilId, nova.admin_senha?.trim() || undefined, email ? null : tel) : {};
        novoAcesso = { dono: true, nome: nomeDono, telefone: tel || null, academia: nova.nome, convite: conv.codigo, email: login.email, senha: login.senha, erro: conv.erro || login.erro };
      } else {
        novoAcesso = { dono: true, nome: nomeDono, telefone: tel || null, academia: nova.nome, erro: "Essa pessoa já tem login: entra com a senha de sempre e a academia nova aparece para ela." };
      }
    }
    if (nova.valor) await sb.from("plataforma_contratos").insert({ academia_id: id, valor_mensal: Number(nova.valor), dia_vencimento: Number(nova.dia || 10) });
    setNova(null); setMsg(novoAcesso ? "Academia criada! Mande o acesso para o dono:" : "Academia criada!"); setAcesso(novoAcesso); carregar();
  }
  async function registrarPagamento(a: any) {
    const comp = new Date(); comp.setDate(1);
    const { error } = await sb.from("plataforma_pagamentos").upsert({ academia_id: a.academia_id, competencia: comp.toISOString().slice(0, 10), valor: a.plataforma_valor || 0, pago_em: new Date().toISOString().slice(0, 10) }, { onConflict: "academia_id,competencia" });
    setMsg(error ? error.message : `Pagamento de ${a.nome} registrado.`); carregar();
  }

  if (ok === null) return <main className="p-6 text-suave">Carregando…</main>;
  if (!ok) return (
    <main className="mx-auto max-w-md space-y-4 p-6">
      <h1 className="text-4xl font-extrabold">Área do master</h1>
      <p className="text-suave">Sua conta não é master.</p>
      <Link href="/minha-conta" className="btn">Minha conta</Link>
    </main>
  );

  async function resetarPilotos() {
    if (!confirm("Apagar os 2 pilotos (Básico e Completo) e criar de novo com os dados de exemplo (datas de hoje)?\n\nTudo o que foi mexido nas demonstrações some. As outras academias não são tocadas.")) return;
    setResetando(true); setMsg("");
    const { data, error } = await sb.rpc("recriar_pilotos");
    setResetando(false);
    setMsg(error ? (error.message.includes("recriar_pilotos") ? "Rode de novo o arquivo supabase/piloto-academias.sql (ele cria o botão de reiniciar)." : "Não deu para reiniciar: " + error.message) : `✅ ${data}`);
  }

  const pagantes = lista.filter((a) => Number(a.plataforma_valor) > 0);
  const previsto = pagantes.reduce((s, a) => s + Number(a.plataforma_valor), 0);
  const recebido = pagantes.filter((a) => a.plataforma_pago_mes).reduce((s, a) => s + Number(a.plataforma_valor), 0);
  const reais = lista.filter((a) => !extra[a.academia_id]?.demonstracao);
  const totalAlunos = reais.reduce((s, a) => s + (a.alunos_ativos || 0), 0);
  const novosMes = reais.reduce((s, a) => s + (a.novos_mes || 0), 0);
  const emAberto = pagantes.filter((a) => !a.plataforma_pago_mes);
  const t = busca.trim().toLowerCase();
  const academiasF = lista
    .filter((a) => verPilotos || !extra[a.academia_id]?.demonstracao)
    .filter((a) => !t || `${a.nome} ${a.slug} ${extra[a.academia_id]?.cidade || ""}`.toLowerCase().includes(t));
  const nPilotos = lista.length - reais.length;

  const Aba = ({ id, children }: { id: typeof aba; children: React.ReactNode }) => (
    <button role="tab" aria-selected={aba === id} onClick={() => irPara(id)}
      className={`flex-1 rounded-xl px-2 py-2.5 font-semibold ${aba === id ? "bg-painel2 shadow" : "text-suave"}`}>{children}</button>
  );

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-5 pb-16 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-extrabold sm:text-5xl">Painel master</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/master/calendario" className="btn-sec">📅 Calendário</Link>
          <Link href="/master/atividade" className="btn-sec">🧾 Atividade e erros</Link>
          <button className="btn-sec" onClick={async () => { await sb.auth.signOut({ scope: "local" }); router.replace("/login"); }}>Sair</button>
        </div>
      </div>

      <div role="tablist" className="sticky top-0 z-20 flex gap-1 rounded-2xl bg-painel p-1 shadow-lg">
        <Aba id="resumo">🏠 Resumo</Aba>
        <Aba id="academias">🥋 Academias <span className="text-sm text-suave">({reais.length})</span></Aba>
        <Aba id="sistema">🛠️ Sistema</Aba>
      </div>
      {msg && <p className="rounded-xl bg-painel p-3 text-sm text-alerta" role="status">{msg} <button className="ml-2 underline" onClick={() => setMsg("")}>ok</button></p>}
      {acesso && <AcessoPronto acesso={acesso} onFechar={() => setAcesso(null)} />}

      {aba === "resumo" && (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[[reais.length, "academias reais"], [totalAlunos, `alunos ativos${novosMes ? ` (+${novosMes} no mês)` : ""}`], [dinheiro(recebido), `recebido de ${dinheiro(previsto)} no mês`], [emAberto.length, "academias com pagamento em aberto"]].map(([v, r]) => (
              <div key={r as string} className="rounded-2xl bg-painel p-4"><p className="numero text-3xl font-bold">{v}</p><p className="text-sm text-suave">{r}</p></div>
            ))}
          </section>
          <VersaoBanco />
          <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
            <div className="space-y-4">
              <SaudeAcademias />
              <ErrosAbertos />
              <UsoSupabase />
              {emAberto.length > 0 && (
                <section className="rounded-2xl bg-painel p-4">
                  <h2 className="text-xl font-bold">💼 Pagamentos em aberto este mês</h2>
                  <ul className="mt-2 space-y-1.5">
                    {emAberto.map((a) => (
                      <li key={a.academia_id} className="flex items-center justify-between gap-2 text-sm">
                        <span>{a.nome} · {dinheiro(a.plataforma_valor)} · dia {a.plataforma_dia}</span>
                        <button className="btn-sec px-2 py-1 text-xs" onClick={() => registrarPagamento(a)}>Recebi</button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
            <aside className="h-fit rounded-2xl bg-painel p-4">
              <div className="mb-3 flex items-center justify-between"><h2 className="text-2xl font-bold">📅 Próximos 45 dias</h2><Link href="/master/calendario" className="text-sm underline">ver tudo</Link></div>
              <ul className="space-y-2">
                {agenda.slice(0, 12).map((e, i) => (
                  <li key={i} className="border-l-4 pl-3" style={{ borderColor: extra[lista.find((a) => a.slug === e.slug)?.academia_id]?.cores?.primaria || "var(--cor)" }}>
                    <p className="text-sm font-semibold">{e.tipo === "campeonato" ? "🥇" : e.tipo === "prova" ? "🎓" : "📅"} {e.titulo}</p>
                    <p className="text-xs text-suave">{e.academia} · {dataHoraBR(e.inicio)}{e.local ? ` · ${e.local}` : ""}</p>
                  </li>
                ))}
                {!agenda.length && <p className="text-sm text-suave">Nenhum evento marcado.</p>}
              </ul>
            </aside>
          </div>
        </>
      )}

      {aba === "academias" && (
        <>
          <TestesMaster academias={Object.values(extra)} onMudou={carregar} />
          <div className="flex flex-wrap items-center gap-2">
            <input className="campo min-w-0 flex-1" type="search" placeholder="🔎 Buscar academia, endereço ou cidade" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar academia" />
            {nPilotos > 0 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={verPilotos} onChange={(e) => setVerPilotos(e.target.checked)} /> mostrar pilotos ({nPilotos})</label>}
            <button className="btn" onClick={() => setNova({ cor: "#7c3aed", tipo: "academia" })}>➕ Nova academia</button>
          </div>
          {nova && (
            <section className="grid gap-3 rounded-2xl border border-linha bg-painel p-4 sm:grid-cols-2">
              <h2 className="text-2xl font-bold sm:col-span-2">Nova academia</h2>
              <input className="campo" placeholder="Nome" onChange={(e) => setNova({ ...nova, nome: e.target.value, slug: slugDe(e.target.value) })} />
              <input className="campo" placeholder="endereço no site" value={nova.slug || ""} onChange={(e) => setNova({ ...nova, slug: slugDe(e.target.value) })} />
              <input className="campo" placeholder="Cidade" onChange={(e) => setNova({ ...nova, cidade: e.target.value })} />
              <select className="campo" value={nova.tipo} onChange={(e) => setNova({ ...nova, tipo: e.target.value })}><option value="academia">Academia</option><option value="projeto_social">Projeto social</option></select>
              <select className="campo" value={nova.plano || "base"} onChange={(e) => setNova({ ...nova, plano: e.target.value, valor: PRECO_PLANO[e.target.value] || "" })}>
                {PLANOS_ESCOLHA.map((k) => <option key={k} value={k}>Plano {ROTULO_PLANO[k]}{PRECO_PLANO[k] ? ` — R$ ${precoBR(PRECO_PLANO[k])}/mês` : " — grátis"}</option>)}
              </select>
              <span />
              <div className="sm:col-span-2"><GuiaPlanos /></div>
              <p className="font-semibold sm:col-span-2">👤 Dono da academia (admin)</p>
              <input className="campo" placeholder="Nome do dono" onChange={(e) => setNova({ ...nova, admin_nome: e.target.value })} />
              <input className="campo" type="tel" inputMode="tel" placeholder="WhatsApp do dono — vira o login (24 99292-4519)" onChange={(e) => setNova({ ...nova, admin_tel: e.target.value })} />
              <div className="flex gap-2">
                <input className="campo min-w-0 flex-1" placeholder="Senha (vazio = gera: Nome + 4 números)" value={nova.admin_senha || ""} onChange={(e) => setNova({ ...nova, admin_senha: e.target.value })} autoComplete="off" />
                <button type="button" className="btn-sec shrink-0 px-3" title="Gerar senha" onClick={() => setNova({ ...nova, admin_senha: senhaProvisoria(nova.admin_nome) })}>🎲</button>
              </div>
              <input className="campo" type="email" placeholder="E-mail do dono (opcional)" onChange={(e) => setNova({ ...nova, admin_email: e.target.value })} />
              <p className="text-xs text-suave sm:col-span-2">O dono entra digitando o <b>WhatsApp (DDD + número, sem +55)</b> e esta senha. Sai uma mensagem pronta para você mandar no WhatsApp dele. Trocar a senha depois é opcional, e dá para ligar o login com o Google.</p>
              <input className="campo" inputMode="decimal" placeholder="Quanto paga por mês para você (opcional)" onChange={(e) => setNova({ ...nova, valor: e.target.value })} />
              <input className="campo" type="number" placeholder="Dia do vencimento" onChange={(e) => setNova({ ...nova, dia: e.target.value })} />
              <input type="color" className="h-12 w-full rounded-xl" value={nova.cor} onChange={(e) => setNova({ ...nova, cor: e.target.value })} />
              <div className="flex gap-2"><button className="btn" onClick={criar}>Criar</button><button className="btn-sec" onClick={() => setNova(null)}>Cancelar</button></div>
            </section>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {academiasF.map((a) => {
              const x = extra[a.academia_id] || {};
              const cor = x.cores?.primaria || "#7c3aed";
              return (
                <article key={a.academia_id} className={`overflow-hidden rounded-2xl bg-painel ${a.ativa ? "" : "opacity-60"}`}>
                  <Faixa cor={cor} altura={8} className="rounded-none" />
                  <div className="space-y-3 p-4">
                    <div>
                      <h2 className="text-2xl font-bold">{a.nome} {a.tipo === "projeto_social" && <span className="chip text-xs">projeto social</span>}</h2>
                      <p className="text-sm text-suave">/{a.slug}{x.dominio ? ` · ${x.dominio}` : ""}{x.cidade ? ` · ${x.cidade}` : ""}</p>
                    </div>
                    <p className="text-sm"><span className="text-suave">Plano:</span> <b>{ROTULO_PLANO[x.plano || "base"] || "Básico"}</b>{x.recursos && Object.keys(x.recursos).length ? <span className="text-suave"> · {Object.keys(x.recursos).length} chavinha(s)</span> : null}</p>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-painel2 p-2"><p className="numero text-xl font-bold">{a.alunos_ativos}</p><p className="text-[11px] text-suave">alunos{a.novos_mes ? ` (+${a.novos_mes})` : ""}</p></div>
                      <div className="rounded-xl bg-painel2 p-2"><p className="numero text-xl font-bold">{a.presenca_30d ?? "—"}%</p><p className="text-[11px] text-suave">presença 30d</p></div>
                      <div className="rounded-xl bg-painel2 p-2"><p className="numero text-xl font-bold">{dinheiro(a.recebido_mes).replace(",00", "")}</p><p className="text-[11px] text-suave">recebeu no mês</p></div>
                    </div>
                    {Number(a.atrasado) > 0 && <p className="text-sm text-erro">Alunos devendo: {dinheiro(a.atrasado)}</p>}
                    {a.proximo_evento && <p className="text-sm">📅 {a.proximo_evento} · {dataHoraBR(a.proximo_evento_data)}</p>}
                    <p className="text-sm">{Number(a.plataforma_valor) > 0
                      ? <>💼 {dinheiro(a.plataforma_valor)} · {a.plataforma_pago_mes ? <b className="text-ok">pago este mês</b> : <b className="text-alerta">em aberto</b>}</>
                      : <span className="text-suave">💼 Cobrança não definida</span>}</p>
                    <div className="flex flex-wrap gap-2">
                      <Link href={`/master/academias/${a.academia_id}`} className="btn text-sm">⚙️ Gerenciar</Link>
                      <Link href={`/${a.slug}/app`} className="btn-sec text-sm">Abrir app</Link>
                      <Link href={`/${a.slug}/pagina`} className="btn-sec text-sm">Página</Link>
                      {Number(a.plataforma_valor) > 0 && !a.plataforma_pago_mes && <button className="btn-sec text-sm" onClick={() => registrarPagamento(a)}>Recebi</button>}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          {!academiasF.length && <p className="text-suave">Nenhuma academia encontrada.</p>}
        </>
      )}

      {aba === "sistema" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-painel p-3 text-sm">
            <span className="font-semibold">🧪 Demonstração:</span>
            <Link href="/" className="btn-sec px-3 py-1.5 text-sm">🏠 Página principal</Link>
            <Link href="/piloto-base/app" className="btn-sec px-3 py-1.5 text-sm">Piloto Básico</Link>
            <Link href="/piloto-completo/app" className="btn-sec px-3 py-1.5 text-sm">Piloto Completo</Link>
            <Link href="/demo" className="btn-sec px-3 py-1.5 text-sm">🎬 Roteiro</Link>
            <button className="btn-sec px-3 py-1.5 text-sm" disabled={resetando} onClick={resetarPilotos}>{resetando ? "♻️ Reiniciando…" : "♻️ Reiniciar pilotos"}</button>
            <DataPilotos atualizar={resetando ? 0 : 1} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ModoManutencao />
            <AvisarNovidade />
            <section className="space-y-2 rounded-2xl bg-painel p-4">
              <h2 className="text-xl font-bold">📦 Backup geral</h2>
              <BackupGeral />
            </section>
            <UsoSupabase />
          </div>
          <StatusIntegracoes />
          <PainelEntrega />
          <EditorPlataforma />
        </div>
      )}
    </main>
  );
}
