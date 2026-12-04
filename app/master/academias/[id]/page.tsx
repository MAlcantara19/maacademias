"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { Faixa } from "@/components/Faixa";
import { dataHoraBR, dinheiro } from "@/lib/util";
import { PLANOS_ESCOLHA, PRECO_PLANO, ROTULO_PLANO, precoBR } from "@/lib/planos";
import { GuiaPlanos } from "@/components/GuiaPlanos";
import { TestesMaster } from "@/components/TestesMaster";
import { ChavinhasRecursos } from "@/components/ChavinhasRecursos";
import { DonoAcesso } from "@/components/DonoAcesso";
import { PreviaLoja, LOJA_PADRAO } from "@/components/PreviaLoja";

type Aba = "resumo" | "recursos" | "cobranca" | "dados";
const ABAS: [Aba, string][] = [["resumo", "📊 Resumo"], ["recursos", "🎛️ Recursos"], ["cobranca", "💼 Cobrança"], ["dados", "✏️ Dados"]];

// Master: tudo de UMA academia, separado em abas (em vez de tudo num cartão só)
export default function AcademiaMaster({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sb = supabaseNavegador();
  const [ok, setOk] = useState<boolean | null>(null);
  const [r, setR] = useState<any>(null);      // números (resumo_master)
  const [a, setA] = useState<any>(null);      // a academia (tabela)
  const [uso, setUso] = useState<any>(null);
  const [aba, setAba] = useState<Aba>("resumo");
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState<any>({});
  const [contrato, setContrato] = useState<{ valor: string; dia: string } | null>(null);

  useEffect(() => {
    const h = location.hash.slice(1) as Aba;
    if (ABAS.some(([k]) => k === h)) setAba(h);
  }, []);
  const irPara = (k: Aba) => { setAba(k); history.replaceState(null, "", `#${k}`); };

  async function carregar() {
    const { data: m } = await sb.rpc("sou_master");
    setOk(!!m);
    if (!m) return;
    const [{ data: res }, { data: ac }, { data: u }] = await Promise.all([
      sb.rpc("resumo_master"),
      sb.from("academias").select("*").eq("id", id).maybeSingle(),
      sb.rpc("uso_armazenamento"),
    ]);
    setR((res || []).find((x: any) => x.academia_id === id) || {});
    setA(ac || false);
    setUso((u || []).find((x: any) => x.academia_id === id) || null);
    if (ac) setForm({ nome: ac.nome, slug: ac.slug, cidade: ac.cidade || "", endereco: ac.endereco || "", whatsapp: ac.whatsapp || "",
      instagram: ac.instagram || "", email: ac.email || "", dominio: ac.dominio || "", tipo: ac.tipo || "academia", cor: ac.cores?.primaria || "#7c3aed" });
  }
  useEffect(() => { carregar(); }, [id]); // eslint-disable-line

  async function atualizar(campos: any, aviso: string) {
    const { error } = await sb.from("academias").update(campos).eq("id", id);
    setMsg(error ? error.message : aviso); carregar();
  }
  async function mudarPlano(plano: string) {
    await sb.from("academias").update({ plano }).eq("id", id);
    const preco = PRECO_PLANO[plano] ?? 0;
    if (preco > 0) await sb.from("plataforma_contratos").upsert({ academia_id: id, valor_mensal: preco, dia_vencimento: r?.plataforma_dia || 10, ativo: true });
    setMsg(`Agora no plano ${ROTULO_PLANO[plano]}.`); carregar();
  }
  async function salvarContrato() {
    if (!contrato) return;
    const { error } = await sb.from("plataforma_contratos").upsert({ academia_id: id, valor_mensal: Number(String(contrato.valor).replace(",", ".") || 0), dia_vencimento: Number(contrato.dia || 10), ativo: true });
    setMsg(error ? error.message : "Cobrança salva."); setContrato(null); carregar();
  }
  async function recebi() {
    const comp = new Date(); comp.setDate(1);
    const { error } = await sb.from("plataforma_pagamentos").upsert({ academia_id: id, competencia: comp.toISOString().slice(0, 10), valor: r?.plataforma_valor || 0, pago_em: new Date().toISOString().slice(0, 10) }, { onConflict: "academia_id,competencia" });
    setMsg(error ? error.message : "Pagamento registrado."); carregar();
  }
  async function conteudo(liberar: boolean) {
    if (liberar) {
      if (!confirm(`Liberar as técnicas, palavras, roletas e quiz do Dojô Alcântara para ${a.nome}?`)) return;
      const { data, error } = await sb.rpc("master_liberar_conteudo", { p_destino: id });
      setMsg(error ? error.message : `${data}.`);
    } else {
      const apagar = confirm(`Desligar o conteúdo de judô em ${a.nome}.\n\nOK = desligar e APAGAR as técnicas/palavras de lá\nCancelar = só desligar (o conteúdo fica guardado)`);
      const { error } = await sb.rpc("master_desligar_conteudo", { p_destino: id, p_apagar: apagar });
      setMsg(error ? error.message : "Conteúdo desligado.");
    }
    carregar();
  }
  async function salvarDados() {
    if (!form.nome?.trim()) return setMsg("O nome é obrigatório.");
    if (form.slug !== a.slug && !confirm(`Trocar o endereço de /${a.slug} para /${form.slug}?\n\nLinks antigos, QR Codes impressos e o app instalado nos celulares param de abrir.`)) return;
    await atualizar({
      nome: form.nome.trim(), slug: form.slug, cidade: form.cidade || null, endereco: form.endereco || null, whatsapp: form.whatsapp || null,
      instagram: form.instagram || null, email: form.email || null, dominio: form.dominio || null, tipo: form.tipo,
      cores: { ...(a.cores || {}), primaria: form.cor },
    }, "Dados salvos.");
  }

  if (ok === null || a === null) return <main className="p-6 text-suave">Carregando…</main>;
  if (!ok) return <main className="p-6"><p className="text-suave">Sua conta não é master.</p></main>;
  if (a === false) return <main className="p-6"><Link href="/master#academias" className="text-sm text-suave">← Academias</Link><p className="mt-3">Academia não encontrada.</p></main>;
  const cor = a.cores?.primaria || "#7c3aed";
  const f = (k: string) => (e: any) => setForm({ ...form, [k]: e.target.value });

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-5 pb-16 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <Link href="/master#academias" className="text-sm text-suave">← Academias</Link>
      <div className="overflow-hidden rounded-2xl bg-painel">
        <Faixa cor={cor} altura={8} className="rounded-none" />
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <h1 className="text-3xl font-extrabold">{a.nome} {a.tipo === "projeto_social" && <span className="chip align-middle text-xs">projeto social</span>}</h1>
            <p className="text-sm text-suave">/{a.slug}{a.dominio ? ` · ${a.dominio}` : ""}{a.cidade ? ` · ${a.cidade}` : ""} · {a.ativa ? "ativa" : <b className="text-erro">desativada</b>}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/${a.slug}/app`} className="btn text-sm">Abrir app</Link>
            <Link href={`/${a.slug}/pagina`} className="btn-sec text-sm">Página</Link>
          </div>
        </div>
      </div>

      <div role="tablist" className="sticky top-0 z-20 grid grid-cols-4 gap-1 rounded-2xl bg-painel p-1 shadow-lg">
        {ABAS.map(([k, t]) => (
          <button key={k} role="tab" aria-selected={aba === k} onClick={() => irPara(k)}
            className={`rounded-xl px-1 py-2.5 text-sm font-semibold sm:text-base ${aba === k ? "bg-painel2 shadow" : "text-suave"}`}>{t}</button>
        ))}
      </div>
      {msg && <p className="rounded-xl bg-painel p-3 text-sm text-alerta" role="status">{msg} <button className="ml-2 underline" onClick={() => setMsg("")}>ok</button></p>}

      {aba === "resumo" && <TestesMaster academias={[a]} onMudou={carregar} />}
      {aba === "resumo" && <DonoAcesso academia={a} />}
      {aba === "resumo" && (
        <section className="space-y-3 rounded-2xl bg-painel p-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-painel2 p-3"><p className="numero text-2xl font-bold">{r?.alunos_ativos ?? 0}</p><p className="text-xs text-suave">alunos{r?.novos_mes ? ` (+${r.novos_mes})` : ""}</p></div>
            <div className="rounded-xl bg-painel2 p-3"><p className="numero text-2xl font-bold">{r?.presenca_30d ?? "—"}%</p><p className="text-xs text-suave">presença 30d</p></div>
            <div className="rounded-xl bg-painel2 p-3"><p className="numero text-2xl font-bold">{dinheiro(r?.recebido_mes).replace(",00", "")}</p><p className="text-xs text-suave">recebeu no mês</p></div>
          </div>
          {Number(r?.atrasado) > 0 && <p className="text-sm text-erro">Alunos devendo: {dinheiro(r.atrasado)}</p>}
          {r?.proximo_evento && <p className="text-sm">📅 Próximo: {r.proximo_evento} · {dataHoraBR(r.proximo_evento_data)}</p>}
          <p className="text-sm text-suave">💾 Espaço usado: {uso?.mb ?? 0} MB ({uso?.mb_feed ?? 0} MB de fotos do feed)</p>
          <div className="flex flex-wrap gap-2 border-t border-linha pt-3">
            <button className="btn-sec text-sm" onClick={() => atualizar({ no_diretorio: !a.no_diretorio }, a.no_diretorio ? "Saiu do diretório." : "Entrou no diretório.")}>{a.no_diretorio ? "No diretório ✓" : "Fora do diretório"}</button>
            <button className="btn-sec text-sm" onClick={() => { if (!a.ativa || confirm(`Desativar ${a.nome}? Ninguém de lá consegue entrar até você ativar de novo.`)) atualizar({ ativa: !a.ativa }, a.ativa ? "Academia desativada." : "Academia ativada."); }}>{a.ativa ? "Desativar" : "Ativar"}</button>
          </div>
        </section>
      )}

      {aba === "recursos" && (
        <section className="space-y-3 rounded-2xl bg-painel p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">Plano:</span>
            <select className="campo w-auto py-1.5" value={a.plano || "base"} onChange={(e) => mudarPlano(e.target.value)}>
              {Array.from(new Set<string>([...PLANOS_ESCOLHA, a.plano || "base"])).map((k) => <option key={k} value={k}>{ROTULO_PLANO[k] || k}{PRECO_PLANO[k] ? ` — R$ ${precoBR(PRECO_PLANO[k])}` : k === "social" ? " — grátis" : ""}{(PLANOS_ESCOLHA as readonly string[]).includes(k) ? "" : " (antigo)"}</option>)}
            </select>
          </div>
          <GuiaPlanos />
          <p className="text-sm text-suave">As chavinhas ligam ou desligam um recurso só nesta academia, por cima do plano. Use para testar uma novidade numa academia antes de soltar para todas.</p>
          <ChavinhasRecursos key={`${a.id}-${a.plano}`} academia={a} onMudou={carregar} />
          {a.slug !== "dojo-alcantara" && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-painel2 p-3 text-sm">
              <span>📦 Conteúdo de judô (Dojô): <b>{a.modulos?.tecnicas ? "liberado" : "não liberado"}</b></span>
              <button className="btn-sec px-2 py-1 text-xs" onClick={() => conteudo(!a.modulos?.tecnicas)}>{a.modulos?.tecnicas ? "Desligar" : "Liberar"}</button>
            </div>
          )}
          <div className="space-y-2 rounded-xl bg-painel2 p-3 text-sm">
            <p className="font-semibold">🛍️ Lojinha {a.recursos?.loja ? <span className="chip ml-1 text-xs">ligada</span> : <span className="text-suave">(ligue a chavinha “Lojinha” acima)</span>}</p>
            <div className="flex flex-wrap gap-2">
              <input className="campo min-w-0 flex-1 py-1.5" placeholder={LOJA_PADRAO} value={form.loja_url ?? (a.loja_url || "")} onChange={(e) => setForm({ ...form, loja_url: e.target.value })} />
              <button className="btn-sec px-3 py-1.5 text-sm" onClick={() => atualizar({ loja_url: (form.loja_url ?? a.loja_url ?? "").trim() || null }, "Link da loja salvo.")}>Salvar link</button>
            </div>
            <p className="text-xs text-suave">Vazio = {LOJA_PADRAO}. Só você (master) troca este link.</p>
            <PreviaLoja url={(form.loja_url ?? a.loja_url) || LOJA_PADRAO} altura={360} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Fotos do feed ficam guardadas por</span>
            <select className="campo w-auto px-2 py-1 text-sm" value={a.feed_retencao_dias || 30} onChange={(e) => atualizar({ feed_retencao_dias: Number(e.target.value) }, "Prazo das fotos salvo.")}>
              {[15, 30, 60, 90, 180].map((d) => <option key={d} value={d}>{d} dias</option>)}
            </select>
          </div>
        </section>
      )}

      {aba === "cobranca" && (
        <section className="space-y-3 rounded-2xl bg-painel p-4">
          <h2 className="text-xl font-bold">O que esta academia paga para você</h2>
          {contrato ? (
            <div className="flex flex-wrap items-center gap-2">
              <input className="campo w-32" inputMode="decimal" placeholder="R$/mês" value={contrato.valor} onChange={(e) => setContrato({ ...contrato, valor: e.target.value })} />
              <input className="campo w-24" type="number" placeholder="dia" value={contrato.dia} onChange={(e) => setContrato({ ...contrato, dia: e.target.value })} />
              <button className="btn text-sm" onClick={salvarContrato}>Salvar</button>
              <button className="btn-sec text-sm" onClick={() => setContrato(null)}>Cancelar</button>
            </div>
          ) : Number(r?.plataforma_valor) > 0 ? (
            <div className="space-y-2">
              <p>💼 {dinheiro(r.plataforma_valor)} todo dia {r.plataforma_dia} · {r.plataforma_pago_mes ? <b className="text-ok">pago este mês</b> : <b className="text-alerta">em aberto</b>}</p>
              <div className="flex gap-2">
                {!r.plataforma_pago_mes && <button className="btn text-sm" onClick={recebi}>Recebi este mês</button>}
                <button className="btn-sec text-sm" onClick={() => setContrato({ valor: String(r.plataforma_valor ?? ""), dia: String(r.plataforma_dia ?? 10) })}>Editar</button>
              </div>
            </div>
          ) : (
            <button className="btn-sec text-sm" onClick={() => setContrato({ valor: String(PRECO_PLANO[a.plano || "base"] || ""), dia: "10" })}>Definir quanto esta academia paga</button>
          )}
        </section>
      )}

      {aba === "dados" && (
        <section className="grid gap-3 rounded-2xl bg-painel p-4 sm:grid-cols-2">
          <div><label className="rotulo">Nome</label><input className="campo" value={form.nome} onChange={f("nome")} /></div>
          <div><label className="rotulo">Endereço no site (/{form.slug})</label><input className="campo" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} /></div>
          <div><label className="rotulo">Cidade</label><input className="campo" value={form.cidade} onChange={f("cidade")} /></div>
          <div><label className="rotulo">Tipo</label>
            <select className="campo" value={form.tipo} onChange={f("tipo")}><option value="academia">Academia</option><option value="projeto_social">Projeto social</option></select>
          </div>
          <div className="sm:col-span-2"><label className="rotulo">Endereço</label><input className="campo" value={form.endereco} onChange={f("endereco")} /></div>
          <div><label className="rotulo">WhatsApp</label><input className="campo" type="tel" value={form.whatsapp} onChange={f("whatsapp")} /></div>
          <div><label className="rotulo">Instagram</label><input className="campo" value={form.instagram} onChange={f("instagram")} /></div>
          <div><label className="rotulo">E-mail</label><input className="campo" type="email" value={form.email} onChange={f("email")} /></div>
          <div><label className="rotulo">Domínio próprio</label><input className="campo" placeholder="suaacademia.com.br" value={form.dominio} onChange={f("dominio")} /></div>
          <div><label className="rotulo">Cor principal</label><input type="color" className="h-12 w-full rounded-xl" value={form.cor} onChange={f("cor")} /></div>
          <div className="flex items-end"><button className="btn w-full" onClick={salvarDados}>Salvar dados</button></div>
        </section>
      )}
    </main>
  );
}
