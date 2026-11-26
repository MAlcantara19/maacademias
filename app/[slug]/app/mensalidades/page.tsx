"use client";
import { comprimir } from "@/lib/imagem";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { MESES, NENHUM, abrirAnexo, dataBR, dinheiro, hojeISO, primeiroNome, whatsapp } from "@/lib/util";
import { gerarPix } from "@/lib/pix";
import { QR } from "@/components/QR";
import { Despesas } from "./Despesas";
import { Repasses } from "./Repasses";

const FORMAS: Record<string, string> = { pix: "Pix", cartao: "Cartão", dinheiro: "Dinheiro", outro: "Outro" };
type Pix = { chave: string; nome: string } | null;

export default function Mensalidades() {
  const ctx = useCtx();
  const a = ctx.academia;
  const porProf = !!a.mensalidade_por_professor;
  const eu = ctx.membroId;
  // professor mexe no que ele recebe; nos outros alunos dele, só se o admin liberou (o banco garante)
  const liberadoGeral = !!a.professor_ve_mensalidades && !!a.professor_mexe_mensalidades;
  const podeMexer = (c: any) => ctx.admin || liberadoGeral || (!!c.recebedor_id && c.recebedor_id === eu);
  const cuidoDeMensalidades = ctx.admin || (porProf && ctx.equipe);
  const sb = supabaseNavegador();
  const base = `/${a.slug}/app`;
  const hoje = hojeISO();
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const [cobrancas, setCobrancas] = useState<any[]>([]);
  const [atrasadas, setAtrasadas] = useState<any[]>([]);
  const [planos, setPlanos] = useState<any[]>([]);
  const [semPlano, setSemPlano] = useState<{ m: any; recebedor: string | null }[]>([]);
  const [equipe, setEquipe] = useState<any[]>([]);
  const [baixa, setBaixa] = useState<any>(null);
  const [reciboZap, setReciboZap] = useState<any>(null);
  const [novoPlano, setNovoPlano] = useState<any>(null);
  const [filtro, setFiltro] = useState("todas");
  const [quem, setQuem] = useState<string>(ctx.admin || !porProf ? "todos" : "meus");
  const [msg, setMsg] = useState("");
  const [pagar, setPagar] = useState<any>(null);        // aluno: painel do Pix / "já paguei"
  const [pixDe, setPixDe] = useState<Record<string, Pix>>({});
  const [meuPix, setMeuPix] = useState<{ chave: string; nome: string } | null>(null);
  const [editPix, setEditPix] = useState(false);

  // Junta nome e telefone do aluno (as visões de cobrança não trazem isso)
  async function comNomes(linhas: any[]) {
    const ids = Array.from(new Set(linhas.map((c) => c.membro_id)));
    if (!ids.length) return linhas;
    const { data } = await sb.from("membros").select("id, perfis(nome, apelido, telefone)").in("id", ids);
    const m = new Map((data || []).map((x: any) => [x.id, x]));
    return linhas.map((c) => ({ ...c, membros: m.get(c.membro_id) }));
  }

  // Pix de cada professor que recebe (para o lembrete e para o aluno pagar)
  async function carregarPix(linhas: any[]) {
    const ids = Array.from(new Set(linhas.map((c) => c.recebedor_id).filter(Boolean))) as string[];
    const falta = ids.filter((id) => !(id in pixDe));
    if (!falta.length) return;
    const res = await Promise.all(falta.map((id) => sb.rpc("pix_recebedor", { p_membro: id })));
    setPixDe((x) => { const n = { ...x }; falta.forEach((id, i) => { n[id] = (res[i].data as Pix) || null; }); return n; });
  }

  async function carregar() {
    if (ctx.equipe) {
      const [c, p, alunos, ass, mats, eq, atr0] = await Promise.all([
        sb.from("cobrancas_atualizadas").select("*").eq("academia_id", a.id).eq("competencia", mes + "-01").order("vencimento"),
        sb.from("planos").select("*").eq("academia_id", a.id).eq("ativo", true).order("valor"),
        sb.from("membros").select("id, perfis(nome)").eq("academia_id", a.id).eq("papel", "aluno").eq("ativo", true),
        sb.from("assinaturas").select("membro_id, recebedor_id, membros!membro_id!inner(academia_id)").eq("membros.academia_id", a.id).eq("ativa", true),
        sb.from("matriculas").select("membro_id, turmas!inner(professor_id, tipo, academia_id, ativa)").eq("status", "ativa").eq("turmas.academia_id", a.id),
        sb.from("membros").select("id, papel, pix_chave, pix_nome, perfis(nome, apelido)").eq("academia_id", a.id).in("papel", ["admin", "professor"]).eq("ativo", true),
        // todos os atrasados (de qualquer mês) para a lista de devedores
        sb.from("cobrancas_atualizadas").select("*").eq("academia_id", a.id).eq("status", "aberta").lt("vencimento", hoje).order("vencimento"),
      ]);
      const linhas = await comNomes(c.data || []);
      setCobrancas(linhas); setPlanos(p.data || []); setEquipe(eq.data || []);
      setAtrasadas(await comNomes(atr0.data || []));
      carregarPix([...(c.data || []), ...(atr0.data || [])]);
      const minha = (eq.data || []).find((x: any) => x.id === eu);
      setMeuPix(minha ? { chave: minha.pix_chave || "", nome: minha.pix_nome || "" } : null);

      // Quem precisa de plano: cada turma normal tem quem recebe (o professor, ou a academia)
      const papel = new Map((eq.data || []).map((x: any) => [x.id, x.papel]));
      const recebedorDa = (t: any) => (porProf && t?.professor_id && papel.get(t.professor_id) === "professor" ? t.professor_id : null);
      const tem = new Set((ass.data || []).map((x: any) => `${x.membro_id}|${x.recebedor_id || ""}`));
      const temAlgum = new Set((ass.data || []).map((x: any) => x.membro_id));
      const porAluno = new Map<string, any[]>();
      (mats.data || []).forEach((x: any) => { if (x.turmas?.ativa !== false) porAluno.set(x.membro_id, [...(porAluno.get(x.membro_id) || []), x.turmas]); });
      const falta: { m: any; recebedor: string | null }[] = [];
      for (const m of alunos.data || []) {
        const ts = porAluno.get(m.id) || [];
        const normais = ts.filter((t) => t?.tipo !== "social");
        if (ts.length && !normais.length) continue; // só projeto social: não paga
        if (!porProf) { if (!temAlgum.has(m.id)) falta.push({ m, recebedor: null }); continue; }
        const quemRecebe = Array.from(new Set((normais.length ? normais : [null]).map(recebedorDa)));
        for (const r of quemRecebe) if (!tem.has(`${m.id}|${r || ""}`)) falta.push({ m, recebedor: r });
      }
      setSemPlano(falta.filter((x) => ctx.admin || (x.recebedor && x.recebedor === eu)));
    } else {
      const ids = ctx.meusAlunos.map((x) => x.id);
      const { data } = await sb.from("cobrancas_atualizadas").select("*").in("membro_id", ids.length ? ids : [NENHUM]).order("competencia", { ascending: false });
      setCobrancas(await comNomes(data || []));
      carregarPix(data || []);
    }
  }
  useEffect(() => { carregar(); }, [mes]); // eslint-disable-line

  const nomeEquipe = (id?: string | null) => {
    const x = equipe.find((e) => e.id === id);
    return x ? x.perfis?.apelido || primeiroNome(x.perfis?.nome) : "";
  };
  // De quem é a mensalidade: "academia" ou o id do professor
  const doQuem = (c: any) => quem === "todos" || (quem === "meus" ? c.recebedor_id === eu : quem === "academia" ? !c.recebedor_id : c.recebedor_id === quem);
  const grupos = useMemo(() => {
    const ids = Array.from(new Set(cobrancas.map((c) => c.recebedor_id || "")));
    return ids.length > 1 || (ids[0] && ids[0] !== eu) ? ids : [];
  }, [cobrancas]); // eslint-disable-line

  const situacao = (c: any) => c.status === "paga" ? "paga" : c.status === "aberta" && c.vencimento < hoje ? "atrasada" : c.status;
  const doMes = cobrancas.filter(doQuem);
  const totais = useMemo(() => ({
    recebido: doMes.filter((c) => c.status === "paga").reduce((s, c) => s + Number(c.valor_pago || c.valor), 0),
    aberto: doMes.filter((c) => situacao(c) === "aberta").reduce((s, c) => s + Number(c.valor), 0),
    atrasado: doMes.filter((c) => situacao(c) === "atrasada").reduce((s, c) => s + Number(c.valor), 0),
  }), [cobrancas, quem]); // eslint-disable-line
  const devedores = useMemo(() => {
    const mapa = new Map<string, any>();
    atrasadas.filter(doQuem).forEach((c: any) => {
      const d = mapa.get(c.membro_id) || { membro: c.membros, membro_id: c.membro_id, meses: [] as any[], total: 0, original: 0 };
      d.meses.push(c); d.total += Number(c.total_atualizado); d.original += Number(c.valor);
      mapa.set(c.membro_id, d);
    });
    return Array.from(mapa.values()).sort((x, y) => y.total - x.total);
  }, [atrasadas, quem]); // eslint-disable-line

  // Cria as cobranças do mês a partir dos planos dos alunos (não duplica).
  // O admin gera todas; o professor, só as que ele recebe.
  async function gerarMes() {
    let q = sb.from("assinaturas").select("*, planos(nome), membros!membro_id!inner(academia_id, ativo)").eq("membros.academia_id", a.id).eq("membros.ativo", true).eq("ativa", true);
    if (!ctx.admin) q = q.eq("recebedor_id", eu || NENHUM);
    const { data: ass } = await q;
    const [ano, m] = mes.split("-").map(Number);
    const ultimo = new Date(ano, m, 0).getDate();
    const linhas = (ass || []).map((s: any) => ({
      academia_id: a.id, membro_id: s.membro_id, competencia: mes + "-01", recebedor_id: s.recebedor_id || null, descricao: s.planos?.nome || null,
      vencimento: `${mes}-${String(Math.min(s.dia_vencimento, ultimo)).padStart(2, "0")}`, valor: s.valor,
    }));
    if (!linhas.length) return setMsg("Nenhum aluno com plano. Defina os planos dos alunos abaixo.");
    const { error } = await sb.from("cobrancas").upsert(linhas, { onConflict: "membro_id,competencia,recebedor_id", ignoreDuplicates: true });
    setMsg(error ? error.message : `Mensalidades de ${MESES[m - 1]} geradas.`);
    carregar();
  }

  async function darBaixa() {
    const { data: paga, error } = await sb.from("cobrancas").update({
      status: "paga", pago_em: baixa.pago_em || hoje, valor_pago: Number(baixa.valor_pago || baixa.valor), forma: baixa.forma || "pix", registrado_por: eu,
    }).eq("id", baixa.id).select("id, recibo_numero, competencia, valor_pago, pago_em").maybeSingle();
    setMsg(error ? error.message : "Pagamento registrado. O recibo já está disponível.");
    if (!error && paga) {
      const [ano, mm] = String(paga.competencia).split("-");
      const nome = baixa.membros?.perfis?.nome || primeiroNome(baixa.membros?.perfis?.apelido);
      const quemRecebeu = baixa.recebedor_id ? ` Recebido por ${baixa.recebedor_nome || nomeEquipe(baixa.recebedor_id)}.` : "";
      setReciboZap({
        numero: baixa.membros?.perfis?.telefone || "",
        texto: `✅ Recibo nº ${paga.recibo_numero} — ${a.nome}\n\nRecebemos de ${nome} o valor de ${dinheiro(paga.valor_pago)} referente à mensalidade de ${MESES[Number(mm) - 1]}/${ano}${baixa.descricao ? ` (${baixa.descricao})` : ""}, pago em ${dataBR(paga.pago_em)}.${quemRecebeu}\n\nRecibo com a logo da academia: ${location.origin}${base}/recibo/${paga.id}\n\nObrigado! 🥋`,
      });
    }
    setBaixa(null); carregar();
  }
  async function desfazer(c: any) {
    if (!confirm("Desfazer este pagamento?")) return;
    await sb.from("cobrancas").update({ status: "aberta", pago_em: null, valor_pago: null, forma: null }).eq("id", c.id); carregar();
  }
  async function isentar(c: any) {
    await sb.from("cobrancas").update({ status: c.status === "isenta" ? "aberta" : "isenta" }).eq("id", c.id); carregar();
  }
  async function salvarPlano() {
    if (!novoPlano?.nome || !novoPlano?.valor) return;
    const dono = ctx.admin ? (novoPlano.professor_id || null) : eu;
    const { error } = await sb.from("planos").insert({ academia_id: a.id, nome: novoPlano.nome, valor: Number(novoPlano.valor), descricao: novoPlano.descricao || null, professor_id: dono });
    setMsg(error ? error.message : "Plano criado.");
    setNovoPlano(null); carregar();
  }
  async function definirPlano(membroId: string, planoId: string, dia: number, recebedor: string | null) {
    const p = planos.find((x) => x.id === planoId);
    if (!p) return;
    const { error } = await sb.from("assinaturas").insert({ membro_id: membroId, plano_id: p.id, valor: p.valor, dia_vencimento: dia || 10, recebedor_id: recebedor });
    if (error) setMsg(error.message);
    carregar();
  }
  async function salvarMeuPix() {
    if (!meuPix) return;
    const { data, error } = await sb.rpc("salvar_meu_pix", { p_academia: a.id, p_chave: meuPix.chave, p_nome: meuPix.nome });
    setMsg(error ? error.message : data ? "Seu Pix foi salvo. Os alunos que pagam para você já veem." : "Não foi possível salvar.");
    if (!error && eu) setPixDe((x) => ({ ...x, [eu]: meuPix.chave ? { chave: meuPix.chave, nome: meuPix.nome } : null }));
    setEditPix(false);
  }

  // Pix de quem recebe: o professor (se for dele) ou a academia
  function pixDaCobranca(c: any): { chave: string; nome: string; cidade: string } | null {
    if (c.recebedor_id) {
      const p = pixDe[c.recebedor_id];
      return p?.chave ? { chave: p.chave, nome: p.nome, cidade: a.pix_cidade || a.cidade || "BRASIL" } : null;
    }
    return a.pix_chave ? { chave: a.pix_chave, nome: a.pix_nome || a.nome, cidade: a.pix_cidade || a.cidade || "BRASIL" } : null;
  }
  function codigoPix(c: any, valor: number, ref: string) {
    const p = pixDaCobranca(c);
    if (!p || !valor) return "";
    return gerarPix({ chave: p.chave, nome: p.nome, cidade: p.cidade, valor, txid: ref.replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "MENS" });
  }
  // Pix copia e cola para colar na mensagem do WhatsApp (o aluno paga direto do banco)
  function pixTexto(c: any, valor: number, ref: string) {
    const cod = codigoPix(c, valor, ref);
    return cod ? `\n\n💠 Pix (${dinheiro(valor)}) — copie e cole no app do banco:\n${cod}` : "";
  }

  // Aluno avisa que pagou: data, forma e o comprovante (opcional)
  async function informar() {
    const c = pagar.c;
    setMsg("");
    let url: string | null = null;
    if (pagar.arquivo) {
      const arq: File = pagar.arquivo;
      const caminho = `${a.id}/comprovantes/${c.id}-${Date.now()}.${arq.name.split(".").pop()}`;
      const up = await sb.storage.from("privado").upload(caminho, await comprimir(arq));
      if (up.error) return setMsg("Não foi possível enviar o comprovante: " + up.error.message);
      url = "privado:" + caminho;
    }
    const { data, error } = await sb.rpc("informar_pagamento", { p_cobranca: c.id, p_data: pagar.data || hoje, p_forma: pagar.forma || "pix", p_url: url, p_obs: pagar.obs || null });
    setMsg(error ? error.message : data ? "Pronto! Avisamos que você pagou. Quando conferirem, o recibo aparece aqui." : "Não foi possível avisar.");
    setPagar(null); carregar();
  }

  const titulo = (c: any) => [c.descricao, porProf && c.recebedor_id ? `prof. ${c.recebedor_nome?.split(" ")[0] || nomeEquipe(c.recebedor_id)}` : ""].filter(Boolean).join(" · ");

  // ---------- Visão do aluno ----------
  if (!ctx.equipe) {
    return (
      <div className="space-y-4">
        <h1 className="text-4xl font-extrabold">Mensalidades</h1>
        {msg && <p className="rounded-xl bg-painel p-3 text-sm" role="status">{msg}</p>}
        {pagar && (() => {
          const valor = Number(pagar.c.total_atualizado || pagar.c.valor);
          const cod = codigoPix(pagar.c, valor, "MENS" + pagar.c.recibo_numero);
          const p = pixDaCobranca(pagar.c);
          return (
            <section className="space-y-3 rounded-2xl bg-painel p-5">
              <h2 className="text-center text-2xl font-bold">{dinheiro(valor)} · {MESES[Number(pagar.c.competencia.slice(5, 7)) - 1]}</h2>
              {titulo(pagar.c) && <p className="text-center text-sm text-suave">{titulo(pagar.c)}</p>}
              {cod && (
                <div className="flex flex-col items-center gap-2 text-center">
                  <QR texto={cod} tamanho={210} />
                  <p className="text-sm text-suave">Pix para <b>{p?.nome}</b>. Abra o app do banco e escaneie, ou copie o código:</p>
                  <button className="btn-sec w-full break-all text-xs" onClick={() => navigator.clipboard.writeText(cod).then(() => setMsg("Código Pix copiado!"))}>📋 Copiar Pix copia e cola</button>
                </div>
              )}
              <div className="space-y-2 border-t border-linha pt-3">
                <p className="font-semibold">Já pagou? Avise aqui</p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-sm">Dia do pagamento<input type="date" className="campo mt-1" max={hoje} value={pagar.data || hoje} onChange={(e) => setPagar({ ...pagar, data: e.target.value })} /></label>
                  <label className="text-sm">Como pagou<select className="campo mt-1" value={pagar.forma || "pix"} onChange={(e) => setPagar({ ...pagar, forma: e.target.value })}>
                    {Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select></label>
                </div>
                <label className="btn-sec flex w-full cursor-pointer justify-center text-sm">{pagar.arquivo ? `🧾 ${pagar.arquivo.name}` : "🧾 Juntar o comprovante (foto ou PDF)"}
                  <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setPagar({ ...pagar, arquivo: e.target.files?.[0] })} />
                </label>
                <input className="campo" placeholder="Recado (opcional)" value={pagar.obs || ""} onChange={(e) => setPagar({ ...pagar, obs: e.target.value })} />
                <button className="btn w-full" onClick={informar}>Avisar que paguei</button>
              </div>
              <button className="block w-full text-center text-sm text-suave underline" onClick={() => setPagar(null)}>Fechar</button>
            </section>
          );
        })()}
        <ul className="space-y-2">
          {cobrancas.map((c) => {
            const s = situacao(c);
            return (
              <li key={c.id} className="flex items-center justify-between gap-3 rounded-2xl bg-painel p-4">
                <div className="min-w-0">
                  <p className="font-semibold">{MESES[Number(c.competencia.slice(5, 7)) - 1]} {c.competencia.slice(0, 4)}{ctx.meusAlunos.length > 1 ? ` · ${c.membros?.perfis?.nome}` : ""}</p>
                  {titulo(c) && <p className="text-sm">{titulo(c)}</p>}
                  <p className="text-sm text-suave">
                    {dinheiro(c.valor)} · vence {dataBR(c.vencimento)}
                    {c.atrasada && Number(c.multa) + Number(c.juros) > 0 && <> · <b className="text-erro">hoje {dinheiro(c.total_atualizado)}</b> (multa {dinheiro(c.multa)} + juros {dinheiro(c.juros)})</>}
                  </p>
                </div>
                {s === "paga"
                  ? <Link href={`${base}/recibo/${c.id}`} className="btn-sec shrink-0 text-sm">✓ Pago · recibo</Link>
                  : (
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={`chip ${s === "atrasada" ? "border-erro text-erro" : ""}`}>{s === "atrasada" ? "Atrasada" : s === "isenta" ? "Isenta" : "Em aberto"}</span>
                      {s !== "isenta" && (c.informado_em || c.comprovante_url
                        ? <span className="text-right text-xs text-suave">💬 Você avisou{c.informado_em ? ` (pago ${dataBR(c.informado_em).slice(0, 5)})` : ""}<br />aguardando confirmar</span>
                        : <button className="btn text-sm" onClick={() => setPagar({ c })}>{pixDaCobranca(c) ? "Pagar / já paguei" : "Já paguei"}</button>)}
                    </div>
                  )}
              </li>
            );
          })}
          {!cobrancas.length && <p className="text-suave">Nenhuma mensalidade registrada.</p>}
        </ul>
      </div>
    );
  }

  // ---------- Visão da equipe ----------
  const lista = doMes.filter((c) => filtro === "todas" || situacao(c) === filtro);
  const avisaram = doMes.filter((c) => c.status === "aberta" && (c.informado_em || c.comprovante_url));
  const meusPlanos = planos.filter((p) => (ctx.admin ? true : p.professor_id === eu));
  const nomeGrupo = (id: string) => (!id ? "Academia" : id === eu ? "Minhas" : `Prof. ${nomeEquipe(id)}`);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-extrabold">Mensalidades</h1>
        <div className="flex gap-2">
          <input type="month" className="campo w-auto" value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mês" />
          {cuidoDeMensalidades && <button className="btn" onClick={gerarMes}>Gerar do mês</button>}
        </div>
      </div>
      {msg && <p className="rounded-xl bg-painel p-3 text-sm" role="status">{msg} <button className="ml-2 underline" onClick={() => setMsg("")}>ok</button></p>}
      {reciboZap && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-painel p-3 text-sm">
          <span>🧾 Mandar o recibo para o aluno?</span>
          <span className="flex gap-2">
            <a className="btn text-sm" target="_blank" href={`https://wa.me/${String(reciboZap.numero).replace(/\D/g, "")}?text=${encodeURIComponent(reciboZap.texto)}`} onClick={() => setTimeout(() => setReciboZap(null), 500)}>Mandar no WhatsApp</a>
            <button className="btn-sec text-sm" onClick={() => setReciboZap(null)}>Agora não</button>
          </span>
        </div>
      )}

      {/* De quem: academia ou cada professor */}
      {grupos.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="De quem">
          {[...(ctx.admin ? ["todos"] : []), ...grupos.map((g) => (g === eu ? "meus" : g || "academia"))].filter((v, i, arr) => arr.indexOf(v) === i).map((k) => (
            <button key={k} className="chip" onClick={() => setQuem(k)} style={quem === k ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>
              {k === "todos" ? "Todas" : k === "meus" ? "Minhas" : k === "academia" ? "Da academia" : nomeGrupo(k)}
            </button>
          ))}
        </div>
      )}

      {/* Meu Pix (quando cada professor recebe) */}
      {porProf && meuPix && (!ctx.admin || meuPix.chave || editPix) && (
        <section className="rounded-2xl bg-painel p-4 text-sm">
          {editPix || !meuPix.chave ? (
            <div className="space-y-2">
              <p className="font-semibold">💠 Seu Pix para receber as mensalidades</p>
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input className="campo" placeholder="Chave Pix (CPF, e-mail, celular ou aleatória)" value={meuPix.chave} onChange={(e) => setMeuPix({ ...meuPix, chave: e.target.value })} />
                <input className="campo" placeholder="Nome que aparece no Pix" value={meuPix.nome} onChange={(e) => setMeuPix({ ...meuPix, nome: e.target.value })} />
                <button className="btn" onClick={salvarMeuPix}>Salvar</button>
              </div>
              <p className="text-xs text-suave">O aluno vê o QR Code com o seu Pix na mensalidade dele. O app não confirma o pagamento sozinho: o aluno avisa e junta o comprovante, e você confirma.</p>
            </div>
          ) : (
            <p className="flex flex-wrap items-center justify-between gap-2">💠 Seu Pix: <b className="break-all">{meuPix.chave}</b> <button className="text-suave underline" onClick={() => setEditPix(true)}>trocar</button></p>
          )}
        </section>
      )}

      {/* Resumo do mês: quanto entrou, quanto falta e o que vence logo */}
      {(() => {
        const previsto = totais.recebido + totais.aberto + totais.atrasado;
        const pct = previsto ? Math.round((100 * totais.recebido) / previsto) : 0;
        const proximos = doMes.filter((c) => c.status === "aberta" && c.vencimento >= hoje && c.vencimento <= new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
        return (
          <section className="space-y-4 rounded-2xl bg-painel p-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-sm text-suave">Recebido em {MESES[Number(mes.slice(5, 7)) - 1]}{quem !== "todos" ? ` · ${quem === "meus" ? "minhas" : quem === "academia" ? "da academia" : nomeGrupo(quem)}` : ""}</p>
                <p className="numero text-4xl font-bold">{dinheiro(totais.recebido)} <span className="text-lg font-normal text-suave">de {dinheiro(previsto)}</span></p>
              </div>
              <p className="numero text-3xl font-bold" style={{ color: "var(--color-ok)" }}>{pct}%</p>
            </div>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-fundo">
              <div style={{ width: `${previsto ? (100 * totais.recebido) / previsto : 0}%`, background: "var(--color-ok)" }} />
              <div style={{ width: `${previsto ? (100 * totais.aberto) / previsto : 0}%`, background: "var(--color-alerta)" }} />
              <div style={{ width: `${previsto ? (100 * totais.atrasado) / previsto : 0}%`, background: "var(--color-erro)" }} />
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: "var(--color-ok)" }} />Pago {dinheiro(totais.recebido)}</span>
              <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: "var(--color-alerta)" }} />A vencer {dinheiro(totais.aberto)}</span>
              <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: "var(--color-erro)" }} />Atrasado {dinheiro(totais.atrasado)}</span>
            </div>
            {proximos.length > 0 && (
              <p className="text-sm text-suave">📅 Vencem nos próximos 7 dias: {proximos.slice(0, 6).map((c) => `${c.membros?.perfis?.apelido || c.membros?.perfis?.nome?.split(" ")[0]} (${dataBR(c.vencimento).slice(0, 5)})`).join(", ")}{proximos.length > 6 ? ` e mais ${proximos.length - 6}` : ""}</p>
            )}
          </section>
        );
      })()}

      {porProf && <Repasses mes={mes} cobrancas={cobrancas} equipe={equipe} />}

      {avisaram.length > 0 && (
        <p className="rounded-xl p-3 text-sm font-semibold" style={{ background: "color-mix(in srgb, var(--color-alerta) 15%, transparent)" }}>
          💬 {avisaram.length} aluno(s) avisaram que pagaram. Confira e toque em “Confirmar”.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {[["todas", "Todas"], ["atrasada", "Atrasadas"], ["aberta", "A vencer"], ["paga", "Pagas"], ["isenta", "Isentas"]].map(([k, v]) => (
          <button key={k} className="chip" onClick={() => setFiltro(k)} style={filtro === k ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>{v}</button>
        ))}
      </div>

      {baixa && (
        <div className="grid gap-2 rounded-2xl border border-linha bg-painel p-4 sm:grid-cols-4">
          <p className="font-semibold sm:col-span-4">Dar baixa: {baixa.membros?.perfis?.nome}{baixa.descricao ? ` · ${baixa.descricao}` : ""}</p>
          <select className="campo" value={baixa.forma || "pix"} onChange={(e) => setBaixa({ ...baixa, forma: e.target.value })} aria-label="Forma">
            {Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input type="date" className="campo" value={baixa.pago_em || hoje} onChange={(e) => setBaixa({ ...baixa, pago_em: e.target.value })} aria-label="Pago em" />
          <input type="number" step="0.01" className="campo" defaultValue={baixa.valor} onChange={(e) => setBaixa({ ...baixa, valor_pago: e.target.value })} aria-label="Valor" />
          <div className="flex gap-2"><button className="btn" onClick={darBaixa}>Confirmar</button><button className="btn-sec" onClick={() => setBaixa(null)}>✕</button></div>
        </div>
      )}

      <ul className="space-y-2">
        {lista.map((c) => {
          const s = situacao(c);
          const nome = c.membros?.perfis?.apelido || c.membros?.perfis?.nome;
          const z = whatsapp(c.membros?.perfis?.telefone, `Oi, ${primeiroNome(nome)}! Passando para lembrar da mensalidade de ${MESES[Number(mes.slice(5, 7)) - 1]}${c.descricao ? ` (${c.descricao})` : ""}: ${dinheiro(c.valor)}, com vencimento em ${dataBR(c.vencimento)}.${s !== "paga" ? pixTexto(c, Number(c.total_atualizado || c.valor), "MENS" + (c.recibo_numero || "")) : ""}\n\nDepois de pagar, é só avisar pelo app (Mensalidades → Já paguei) e juntar o comprovante. Obrigado! 🥋`);
          const mexo = podeMexer(c);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-painel p-3" style={{ borderLeft: `4px solid ${s === "paga" ? "var(--color-ok)" : s === "atrasada" ? "var(--color-erro)" : "var(--color-linha)"}` }}>
              <div className="min-w-0 flex-1">
                <Link href={`${base}/alunos/${c.membro_id}`} className="font-semibold">{nome}</Link>
                {titulo(c) && <p className="text-sm">{titulo(c)}</p>}
                <p className="text-sm text-suave">
                  {dinheiro(c.valor)} · vence {dataBR(c.vencimento)}
                  {s === "paga" ? ` · pago ${dataBR(c.pago_em)} (${FORMAS[c.forma] || c.forma}) · recibo nº ${c.recibo_numero}` : s === "atrasada" ? ` · ATRASADA há ${c.dias_atraso} dia(s)` : s === "isenta" ? " · isenta" : ""}
                </p>
                {s === "atrasada" && Number(c.multa) + Number(c.juros) > 0 && (
                  <p className="text-sm">Hoje: <b className="text-erro">{dinheiro(c.total_atualizado)}</b> <span className="text-suave">(multa {dinheiro(c.multa)} + juros {dinheiro(c.juros)})</span></p>
                )}
                {s !== "paga" && (c.informado_em || c.comprovante_url) && (
                  <p className="text-sm font-semibold" style={{ color: "var(--color-alerta)" }}>
                    💬 Avisou que pagou{c.informado_em ? ` em ${dataBR(c.informado_em)}` : ""}{c.informado_forma ? ` por ${FORMAS[c.informado_forma] || c.informado_forma}` : ""}
                    {c.informado_obs ? <span className="font-normal"> · “{c.informado_obs}”</span> : null}
                    {c.comprovante_url && <> · <button className="underline" onClick={() => abrirAnexo(sb, c.comprovante_url)}>ver comprovante</button></>}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {s === "paga" ? (
                  <>
                    <Link href={`${base}/recibo/${c.id}`} className="btn-sec text-sm">Recibo</Link>
                    {mexo && <button className="text-sm text-suave underline" onClick={() => desfazer(c)}>desfazer</button>}
                  </>
                ) : (
                  <>
                    {mexo && (c.informado_em || c.comprovante_url
                      ? <button className="btn text-sm" onClick={() => setBaixa({ ...c, valor: c.atrasada ? c.total_atualizado : c.valor, pago_em: c.informado_em || hoje, forma: c.informado_forma || "pix" })}>Confirmar</button>
                      : <button className="btn text-sm" onClick={() => setBaixa({ ...c, valor: c.atrasada ? c.total_atualizado : c.valor, pago_em: hoje, forma: "pix" })}>Dar baixa</button>)}
                    {z && s !== "isenta" && <a href={z} target="_blank" className="btn-sec text-sm">Lembrar</a>}
                    {mexo && <button className="text-sm text-suave underline" onClick={() => isentar(c)}>{s === "isenta" ? "cobrar" : "isentar"}</button>}
                  </>
                )}
              </div>
            </li>
          );
        })}
        {!lista.length && <p className="text-suave">Nenhuma mensalidade neste mês.{cuidoDeMensalidades ? " Toque em “Gerar do mês”." : ""}</p>}
      </ul>

      {ctx.admin && <Despesas mes={mes} recebido={totais.recebido} />}

      {/* Devedores (todos os meses) */}
      {devedores.length > 0 && (
        <section className="rounded-2xl bg-painel p-4">
          <h2 className="mb-1 text-2xl font-bold">Em atraso ({devedores.length})</h2>
          <p className="mb-3 text-sm text-suave">
            Total com multa e juros: <b className="text-erro">{dinheiro(devedores.reduce((s, d) => s + d.total, 0))}</b>
            {" "}(sem acréscimos: {dinheiro(devedores.reduce((s, d) => s + d.original, 0))})
          </p>
          <ul className="space-y-2">
            {devedores.map((d) => {
              const nome = d.membro?.perfis?.apelido || d.membro?.perfis?.nome;
              const unico = new Set(d.meses.map((c: any) => c.recebedor_id || "")).size === 1;
              const z = whatsapp(d.membro?.perfis?.telefone, `Oi, ${primeiroNome(nome)}! Tudo bem? Consta em aberto: ${d.meses.map((c: any) => `${MESES[Number(c.competencia.slice(5, 7)) - 1]}${c.descricao ? ` (${c.descricao})` : ""}, venc. ${dataBR(c.vencimento)}`).join("; ")}. Total atualizado: ${dinheiro(d.total)}.${unico ? pixTexto(d.meses[0], Number(d.total), "DEB" + String(d.membro_id).slice(0, 8)) : ""}\n\nTambém dá para pagar pelo app. Qualquer coisa, me chama! 🥋`);
              return (
                <li key={d.membro_id} className="flex flex-wrap items-center gap-3 rounded-xl bg-painel2 p-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`${base}/alunos/${d.membro_id}`} className="font-semibold">{nome}</Link>
                    <p className="text-sm text-suave">{d.meses.map((c: any) => `${dataBR(c.vencimento).slice(0, 5)} (${c.dias_atraso}d)`).join(" · ")}</p>
                  </div>
                  <span className="numero text-lg font-bold text-erro">{dinheiro(d.total)}</span>
                  {z && <a href={z} target="_blank" className="btn-sec text-sm">Cobrar</a>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Planos (da academia e de cada professor) */}
      {cuidoDeMensalidades && <section className="rounded-2xl bg-painel p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-2xl font-bold">{ctx.admin ? "Planos" : "Meus planos"}</h2>
          <button className="btn-sec text-sm" onClick={() => setNovoPlano({})}>Novo plano</button>
        </div>
        {novoPlano && (
          <div className="mb-3 grid gap-2 sm:grid-cols-4">
            <input className="campo" placeholder="Nome (ex.: Judô 2x por semana)" onChange={(e) => setNovoPlano({ ...novoPlano, nome: e.target.value })} />
            <input className="campo" type="number" step="0.01" placeholder="Valor" onChange={(e) => setNovoPlano({ ...novoPlano, valor: e.target.value })} />
            {ctx.admin && porProf ? (
              <select className="campo" value={novoPlano.professor_id || ""} onChange={(e) => setNovoPlano({ ...novoPlano, professor_id: e.target.value })} aria-label="Quem recebe">
                <option value="">Quem recebe: a academia</option>
                {equipe.filter((x) => x.papel === "professor").map((x) => <option key={x.id} value={x.id}>Quem recebe: {x.perfis?.nome}</option>)}
              </select>
            ) : <input className="campo" placeholder="Descrição" onChange={(e) => setNovoPlano({ ...novoPlano, descricao: e.target.value })} />}
            <button className="btn" onClick={salvarPlano}>Salvar</button>
          </div>
        )}
        <ul className="space-y-1">
          {meusPlanos.map((p) => (
            <li key={p.id} className="flex justify-between gap-2">
              <span>{p.nome}{porProf && ctx.admin ? <span className="text-sm text-suave"> · {p.professor_id ? `prof. ${nomeEquipe(p.professor_id)}` : "academia"}</span> : null}</span>
              <span className="numero">{dinheiro(p.valor)}</span>
            </li>
          ))}
          {!meusPlanos.length && <li className="text-sm text-suave">Nenhum plano ainda. Crie um (ex.: “Judô 2x por semana — R$ 120”).</li>}
        </ul>
      </section>}

      {cuidoDeMensalidades && semPlano.length > 0 && (
        <section className="rounded-2xl bg-painel p-4">
          <h2 className="mb-1 text-2xl font-bold">Alunos sem plano ({semPlano.length})</h2>
          <p className="mb-3 text-sm text-suave">Defina o plano e o dia do vencimento para entrarem no “Gerar do mês”. Alunos só de turmas de projeto social não aparecem aqui.</p>
          <ul className="space-y-2">
            {semPlano.map((x) => {
              const opcoes = planos.filter((p) => (p.professor_id || null) === x.recebedor);
              return <LinhaPlano key={`${x.m.id}-${x.recebedor || ""}`} m={x.m} rotulo={porProf && ctx.admin ? (x.recebedor ? `prof. ${nomeEquipe(x.recebedor)}` : "academia") : ""} planos={opcoes} onSalvar={(pl, dia) => definirPlano(x.m.id, pl, dia, x.recebedor)} />;
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function LinhaPlano({ m, rotulo, planos, onSalvar }: { m: any; rotulo: string; planos: any[]; onSalvar: (plano: string, dia: number) => void }) {
  const [plano, setPlano] = useState(planos[0]?.id || "");
  const [dia, setDia] = useState(10);
  return (
    <li className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2">
      <span className="truncate">{m.perfis?.nome}{rotulo ? <span className="text-sm text-suave"> · {rotulo}</span> : null}</span>
      {planos.length ? (
        <>
          <select className="campo w-auto" value={plano} onChange={(e) => setPlano(e.target.value)} aria-label="Plano">{planos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
          <input className="campo w-20" type="number" min={1} max={31} value={dia} onChange={(e) => setDia(Number(e.target.value))} aria-label="Dia do vencimento" />
          <button className="btn-sec text-sm" onClick={() => onSalvar(plano, dia)}>Salvar</button>
        </>
      ) : <span className="col-span-3 text-right text-xs text-suave">crie um plano {rotulo ? `(${rotulo})` : ""} acima</span>}
    </li>
  );
}
