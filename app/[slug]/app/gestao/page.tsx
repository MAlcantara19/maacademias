"use client";
import { criarLogin } from "@/lib/criarLogin";
import { useEffect, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { DIAS, dataBR, hora, primeiroNome, whatsapp } from "@/lib/util";
import { Faixa } from "@/components/Faixa";
import { Avatar } from "@/components/Avatar";
import { Equipe } from "./Equipe";
import { SeletorGraduacao } from "@/components/SeletorGraduacao";
import { AcessoPronto, gerarConvite, type Acesso } from "@/components/AcessoPronto";
import { EditorFaixas } from "./EditorFaixas";
import { CORES_PADRAO, ICONES_MODALIDADE, iconeDaArte, infoParaSalvar, modeloDaArte } from "@/lib/faixasArtes";
import { limparCache } from "@/lib/cache";
import { comDesfazer, useMsg } from "@/lib/toast";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CampoHora, HorasRapidas } from "@/components/CampoHora";
import { PUBLICOS, duracaoMin, linkMaps, locaisDa, somarMinutos, turmaNova, type Local } from "@/lib/horarios";
import { addDias, hojeISO } from "@/lib/util";

// Cadastro de modalidades, turmas, horários e professores (sem precisar de SQL)
export default function Gestao() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const acad = ctx.academia.id;
  const [aba, setAba] = useState("turmas");
  const [mods, setMods] = useState<any[]>([]);
  const [turmas, setTurmas] = useState<any[]>([]);
  const [profs, setProfs] = useState<any[]>([]);
  const [alunos, setAlunos] = useState<any[]>([]);
  const [form, setForm] = useState<any>(null);
  const [hor, setHor] = useState<Record<string, any>>({});
  const [msg, setMsg] = useMsg();
  const [acesso, setAcesso] = useState<Acesso | null>(null);
  const [vagas, setVagas] = useState<Record<string, any>>({});
  const [fila, setFila] = useState<any[]>([]);
  const [novoFila, setNovoFila] = useState<Record<string, any>>({});
  const [regras, setRegras] = useState<Record<string, any>>({});
  const router = useRouter();
  const [locais, setLocais] = useState<Local[]>(() => (Array.isArray(ctx.academia.locais) ? ctx.academia.locais : []));
  const [novoLocal, setNovoLocal] = useState<Local | null>(null);
  const opcoesLocal = locaisDa({ ...ctx.academia, locais });

  async function carregar() {
    const [m, t, p, a] = await Promise.all([
      sb.from("modalidades").select("*").eq("academia_id", acad).order("ordem"),
      sb.from("turmas").select("*, horarios(*)").eq("academia_id", acad).order("nome"),
      sb.from("membros").select("*, perfis(nome, apelido, email, foto_url, telefone, user_id), professores_modalidades(modalidade_id, whatsapp_publico, bio, graduacao)").eq("academia_id", acad).in("papel", ["professor", "admin"]),
      sb.from("membros").select("perfil_id, perfis(nome)").eq("academia_id", acad).eq("papel", "aluno").eq("ativo", true),
    ]);
    setMods(m.data || []); setTurmas(t.data || []); setProfs(p.data || []); setAlunos(a.data || []);
    const [v, f] = await Promise.all([
      sb.from("turmas_vagas").select("*").eq("academia_id", acad),
      sb.from("lista_espera").select("*").eq("academia_id", acad).in("status", ["aguardando", "chamado"]).order("criado_em"),
    ]);
    setVagas(Object.fromEntries((v.data || []).map((x: any) => [x.turma_id, x])));
    setFila(f.data || []);
    const { data: rg } = await sb.from("regras_graduacao").select("*").in("modalidade_id", (m.data || []).map((x: any) => x.id).concat(["00000000-0000-0000-0000-000000000000"]));
    setRegras(Object.fromEntries((rg || []).map((r: any) => [r.modalidade_id + "|" + r.faixa, r])));
  }
  useEffect(() => {
    carregar().then(() => {
      // voltando da turma: abre a edição pedida (?editar=) ou rola até a turma (#turma-…)
      const q = new URLSearchParams(window.location.search), ed = q.get("editar");
      setTimeout(() => {
        if (ed) {
          setTurmas((ts) => { const t = ts.find((x) => x.id === ed); if (t) setForm({ ...t, tipo: "turma", tipo_turma: t.tipo, nova: turmaNova(t) }); return ts; });
          window.history.replaceState(null, "", window.location.pathname);
          window.scrollTo({ top: 0 });
        } else if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "start" });
      }, 60);
    });
  }, []); // eslint-disable-line

  const professores = profs.filter((p) => p.papel === "professor");
  const nomeProf = (id: string) => { const p = profs.find((x) => x.id === id); return p ? p.perfis?.apelido || p.perfis?.nome : "—"; };

  // ---------- Modalidades ----------
  async function salvarModalidade() {
    const faixas = (form.faixas || []).filter((f: any) => f.nome.trim());
    if (!form.nome?.trim()) return setMsg("Escreva o nome da modalidade.");
    const dados: any = {
      academia_id: acad, nome: form.nome, descricao: form.descricao || null, cor: form.cor || "#7c3aed", icone: form.icone || "🥋",
      graduacoes: faixas.map((f: any) => f.nome.trim()), cores_graduacoes: faixas.map((f: any) => f.cor),
      ordem: form.ordem ?? mods.length + 1, graus_max: form.graus_max ?? 4,
      faixas_info: faixas.map(infoParaSalvar), estilo_grau: form.estilo_grau || null,
    };
    let { error } = form.id ? await sb.from("modalidades").update(dados).eq("id", form.id) : await sb.from("modalidades").insert(dados);
    let aviso = "";
    if (error && /faixas_info|estilo_grau/.test(error.message)) {
      // banco ainda sem o ATUALIZAR-36: salva o básico
      delete dados.faixas_info; delete dados.estilo_grau;
      ({ error } = form.id ? await sb.from("modalidades").update(dados).eq("id", form.id) : await sb.from("modalidades").insert(dados));
      aviso = " (para guardar 2ª cor e dan de cada faixa, rode o ATUALIZAR-36.sql)";
    }
    limparCache("faixas:");
    setMsg(error ? error.message : "Modalidade salva." + aviso); setForm(null); carregar();
  }
  function editarModalidade(m?: any) {
    const modelo = !m ? modeloDaArte("") : null;
    setForm({
      tipo: "modalidade", ...(m || { cor: "#7c3aed", icone: "🥋", graus_max: 4 }),
      estilo_grau: m?.estilo_grau || "",
      faixas: m ? (m.graduacoes || []).map((n: string, i: number) => ({ nome: n, cor: m.cores_graduacoes?.[i] || CORES_PADRAO[n.toLowerCase()] || "#888888", ...((m.faixas_info || [])[i] || {}) }))
        : (modelo?.faixas || ["Branca", "Azul", "Roxa", "Marrom", "Preta"].map((n) => ({ nome: n, cor: CORES_PADRAO[n.toLowerCase()] }))),
    });
  }

  // ---------- Turmas e horários ----------
  async function salvarTurma() {
    const dados = { academia_id: acad, nome: form.nome, modalidade_id: form.modalidade_id, professor_id: form.professor_id || null, publico: form.publico || null, vagas: form.vagas ? Number(form.vagas) : null,
      whatsapp_grupo: form.whatsapp_grupo?.trim() || null, tipo: form.tipo_turma === "social" ? "social" : "normal" };
    if (!dados.modalidade_id) return setMsg("Escolha a modalidade.");
    // sem nome: vira "Modalidade + público" (ex.: Judô Kids)
    if (!dados.nome?.trim()) dados.nome = [mods.find((m) => m.id === dados.modalidade_id)?.nome, dados.publico].filter(Boolean).join(" ");
    const extra = { nova_ate: form.nova ? form.nova_ate || addDias(hojeISO(), 30) : null };
    let { error } = form.id ? await sb.from("turmas").update({ ...dados, ...extra }).eq("id", form.id) : await sb.from("turmas").insert({ ...dados, ...extra });
    let aviso = "";
    if (error && /nova_ate/.test(error.message)) {
      ({ error } = form.id ? await sb.from("turmas").update(dados).eq("id", form.id) : await sb.from("turmas").insert(dados));
      aviso = " (para a etiqueta “Turma nova”, rode o ATUALIZAR-38.sql)";
    }
    setMsg(error ? error.message : "Turma salva." + aviso); setForm(null); carregar();
  }
  async function excluirTurma(t: any) {
    const { count } = await sb.from("matriculas").select("id", { count: "exact", head: true }).eq("turma_id", t.id).eq("status", "ativa");
    const txt = count ? `A turma “${t.nome}” tem ${count} aluno(s) matriculado(s). Excluir apaga a turma, os horários e o histórico de chamadas dela (os alunos continuam cadastrados). Se for só uma pausa, use “Desativar”.

Excluir mesmo assim?`
      : `Excluir a turma “${t.nome}” e os horários dela?`;
    if (!confirm(txt)) return;
    setForm(null);
    setTurmas((l) => l.filter((x) => x.id !== t.id));
    comDesfazer(`Turma “${t.nome}” excluída.`, async () => { const r = await sb.from("turmas").delete().eq("id", t.id); if (r.error) { setMsg(r.error.message); carregar(); } }, { aoDesfazer: carregar });
  }
  async function excluirModalidade(m: any) {
    const [{ count: nt }, { count: ng }] = await Promise.all([
      sb.from("turmas").select("id", { count: "exact", head: true }).eq("modalidade_id", m.id),
      sb.from("graduacoes").select("id", { count: "exact", head: true }).eq("modalidade_id", m.id),
    ]);
    const partes = [nt ? `${nt} turma(s)` : "", ng ? `${ng} graduação(ões) de alunos` : ""].filter(Boolean).join(" e ");
    if (!confirm(partes ? `“${m.nome}” tem ${partes}. Excluir a modalidade apaga tudo isso junto (as técnicas e regras de faixa dela também).

Excluir mesmo assim?` : `Excluir a modalidade “${m.nome}”?`)) return;
    setForm(null);
    setMods((l) => l.filter((x) => x.id !== m.id));
    comDesfazer(`Modalidade “${m.nome}” excluída.`, async () => { const r = await sb.from("modalidades").delete().eq("id", m.id); limparCache("faixas:"); if (r.error) { setMsg(r.error.message); carregar(); } }, { aoDesfazer: carregar });
  }

  // ---------- Locais (com link do Google Maps) ----------
  async function salvarLocais(lista: Local[]) {
    const antes = locais;
    setLocais(lista);
    const { error } = await sb.from("academias").update({ locais: lista }).eq("id", acad);
    if (error) { setLocais(antes); return setMsg(/locais/.test(error.message) ? "Para guardar os locais, rode o ATUALIZAR-38.sql." : error.message); }
    setNovoLocal(null); router.refresh();
  }
  async function addHorario(turmaId: string) {
    const h = hor[turmaId] || {};
    const dias: number[] = h.dias || [];
    const fim = h.fim || (h.inicio ? somarMinutos(h.inicio, Number(h.dur || 60)) : "");
    if (!dias.length || !h.inicio || !fim) return setMsg("Escolha o(s) dia(s) e o horário de início.");
    const local = h.local === "__outro" ? h.localOutro?.trim() || null : h.local ?? (opcoesLocal.length === 1 ? opcoesLocal[0].nome : null);
    const { error } = await sb.from("horarios").insert(dias.map((d) => ({ turma_id: turmaId, dia_semana: d, hora_inicio: h.inicio, hora_fim: fim, tipo_treino: h.tipo || null, local: local || null,
      ...(h.vale_de ? { vale_de: h.vale_de } : {}) })));
    setMsg(error ? (error.message.includes("check") ? "O fim precisa ser depois do início." : error.message) : `${dias.length > 1 ? `${dias.length} horários adicionados` : "Horário adicionado"}.`);
    setHor({ ...hor, [turmaId]: {} }); carregar();
  }
  async function apagarHorario(id: string) {
    // some na hora; dá para desfazer por alguns segundos (as chamadas já feitas continuam salvas)
    setTurmas((l) => l.map((t) => ({ ...t, horarios: (t.horarios || []).filter((h: any) => h.id !== id) })));
    comDesfazer("Horário apagado.", () => sb.from("horarios").delete().eq("id", id), { aoDesfazer: carregar });
  }
  async function alternarTurma(t: any) {
    await sb.from("turmas").update({ ativa: !t.ativa }).eq("id", t.id); carregar();
  }

  // ---------- Regras de graduação ----------
  async function salvarRegra(modId: string, faixa: string, campo: string, valor: string) {
    const atual = regras[modId + "|" + faixa] || { min_aulas: 40, min_meses: 6 };
    const novo = { modalidade_id: modId, faixa, min_aulas: Number(atual.min_aulas), min_meses: Number(atual.min_meses), idade_minima: atual.idade_minima ?? null, [campo]: valor === "" ? null : Number(valor) };
    const { error } = await sb.from("regras_graduacao").upsert(novo, { onConflict: "modalidade_id,faixa" });
    if (error) return setMsg(error.message);
    setRegras({ ...regras, [modId + "|" + faixa]: novo });
  }

  // ---------- Lista de espera ----------
  async function addFila(turmaId: string) {
    const n = novoFila[turmaId] || {};
    if (!n.nome) return setMsg("Informe o nome para a lista de espera.");
    await sb.from("lista_espera").insert({ academia_id: acad, turma_id: turmaId, nome: n.nome, telefone: n.telefone || null });
    setNovoFila({ ...novoFila, [turmaId]: {} }); carregar();
  }
  async function mudarFila(id: string, status: string) {
    await sb.from("lista_espera").update({ status, chamado_em: status === "chamado" ? new Date().toISOString() : undefined }).eq("id", id);
    carregar();
  }

  // ---------- Professores ----------
  async function salvarProfessor() {
    let perfilId = form.perfil_id;
    const emailNovo = form.email?.trim().toLowerCase() || "";
    // é você mesmo (mesmo e-mail do seu login)? usa o seu cadastro, sem duplicar
    if (!perfilId && emailNovo && emailNovo === String(ctx.perfil?.email || "").toLowerCase()) perfilId = ctx.perfil.id;
    // já existe alguém com esse e-mail que eu consigo ver? usa o mesmo cadastro
    if (!perfilId && emailNovo) perfilId = (await sb.from("perfis").select("id").ilike("email", emailNovo).limit(1)).data?.[0]?.id;
    if (!perfilId) {
      if (!form.nome?.trim()) return setMsg("Preencha o nome. O e-mail é opcional: sem ele, a pessoa ativa o acesso pelo link do convite.");
      perfilId = crypto.randomUUID();
      const r = await sb.from("perfis").insert({ id: perfilId, nome: form.nome.trim(), email: form.email?.trim().toLowerCase() || null, telefone: form.whatsapp || null });
      if (r.error) return setMsg(r.error.message);
    }
    const membroId = crypto.randomUUID();
    const papel = form.papel === "admin_professor" ? "professor" : form.papel || "professor";
    const r2 = await sb.from("membros").insert({ id: membroId, academia_id: acad, perfil_id: perfilId, papel });
    if (r2.error) return setMsg(r2.error.message.includes("duplicate") ? "Essa pessoa já tem esse papel aqui." : r2.error.message);
    if (form.papel === "admin_professor") await sb.from("membros").insert({ academia_id: acad, perfil_id: perfilId, papel: "admin" });
    if ((form.modalidades || []).length) {
      await sb.from("professores_modalidades").insert(form.modalidades.map((m: string) => ({ membro_id: membroId, modalidade_id: m, whatsapp_publico: form.whatsapp || null, bio: form.bio || null, graduacao: form.graduacao || null })));
    }
    // Acesso: convite por link (entra com o Google) e senha provisória (login = e-mail ou, sem e-mail, o WhatsApp)
    const { data: pf } = await sb.from("perfis").select("nome, email, telefone, user_id").eq("id", perfilId).maybeSingle();
    if (pf?.user_id) { setMsg(`${pf.nome} cadastrado(a). Essa pessoa já tem login: é só entrar.`); setForm(null); carregar(); return; }
    const conv = await gerarConvite(sb, perfilId, acad);
    const login = pf?.email || pf?.telefone ? await criarLogin(sb, perfilId, undefined, pf?.email ? null : pf?.telefone) : {};
    setAcesso({ nome: pf?.nome || form.nome, telefone: pf?.telefone || form.whatsapp, academia: ctx.academia.nome, convite: conv.codigo,
      email: (login as any).email, senha: (login as any).senha, erro: conv.erro });
    setMsg(""); setForm(null); carregar();
  }
  // "Sou professor aqui": quem já tem login (admin, dono ou master) entra na equipe de professores sem novo cadastro
  const euProf = profs.find((p) => p.perfil_id === ctx.perfil?.id && p.papel === "professor");
  async function meAdicionarProfessor(modalidades: string[]) {
    if (!ctx.perfil?.id) return setMsg("Entre com a sua conta para se adicionar.");
    let id = euProf?.id;
    if (euProf && !euProf.ativo) await sb.from("membros").update({ ativo: true, saiu_em: null }).eq("id", euProf.id);
    if (!id) {
      const r = await sb.from("membros").insert({ academia_id: acad, perfil_id: ctx.perfil.id, papel: "professor" }).select("id").single();
      if (r.error) return setMsg(r.error.message);
      id = r.data.id;
    }
    if (modalidades.length) await sb.from("professores_modalidades").upsert(modalidades.map((m) => ({ membro_id: id, modalidade_id: m, whatsapp_publico: ctx.perfil?.telefone || null })), { onConflict: "membro_id,modalidade_id", ignoreDuplicates: true });
    setMsg("Pronto: você está na equipe de professores ✓"); setForm(null); carregar(); router.refresh();
  }
  async function alternarModalidadeProf(p: any, modId: string) {
    const tem = (p.professores_modalidades || []).some((x: any) => x.modalidade_id === modId);
    if (tem) await sb.from("professores_modalidades").delete().eq("membro_id", p.id).eq("modalidade_id", modId);
    else await sb.from("professores_modalidades").insert({ membro_id: p.id, modalidade_id: modId, whatsapp_publico: p.perfis?.telefone || null });
    carregar();
  }
  async function alternarAtivo(p: any) {
    await sb.from("membros").update({ ativo: !p.ativo }).eq("id", p.id); carregar();
  }

  const f = (k: string, v: any) => setForm((x: any) => ({ ...x, [k]: v }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-4xl font-extrabold">{ctx.admin ? "Turmas e equipe" : "Minhas turmas"}</h1>
        <Link href={`/${ctx.academia.slug}/app/cadastros`} className="btn-sec text-sm">🗃️ Cadastro geral</Link>
      </div>
      {!ctx.admin && <p className="text-sm text-suave">Você vê e organiza os horários das suas turmas. Criar turmas, modalidades e professores é com o admin.</p>}
      <div className="flex gap-1 rounded-2xl bg-painel p-1">
        {[["turmas", "Turmas e horários"], ["modalidades", "Modalidades"], ["equipe", "Professores"]].map(([k, v]) => (
          <button key={k} onClick={() => { setAba(k); setForm(null); }} className={`flex-1 rounded-xl py-2 text-sm font-semibold ${aba === k ? "bg-painel2" : "text-suave"}`}>{v}</button>
        ))}
      </div>
      {msg && <p className="text-sm text-suave">{msg}</p>}
      {acesso && <AcessoPronto acesso={acesso} onFechar={() => setAcesso(null)} />}

      {/* ===== Turmas ===== */}
      {aba === "turmas" && (
        <>
          {ctx.admin && <button className="btn" onClick={() => setForm({ tipo: "turma", modalidade_id: mods[0]?.id })} disabled={!mods.length}>Nova turma</button>}
          {!mods.length && <p className="text-suave">Cadastre uma modalidade primeiro.</p>}
          {form?.tipo === "turma" && (
            <div className="grid gap-2 rounded-2xl border border-linha bg-painel p-4 sm:grid-cols-2">
              <select className="campo" value={form.modalidade_id || ""} onChange={(e) => f("modalidade_id", e.target.value)} aria-label="Modalidade">
                {mods.map((m) => <option key={m.id} value={m.id}>{m.icone} {m.nome}</option>)}
              </select>
              <input className="campo" list="publicos-turma" placeholder="Público: Kids, Adulto, Feminino…" value={form.publico || ""} onChange={(e) => f("publico", e.target.value)} aria-label="Público" />
              <datalist id="publicos-turma">{PUBLICOS.map((x) => <option key={x} value={x} />)}</datalist>
              <div className="flex flex-wrap gap-1 sm:col-span-2">
                {PUBLICOS.slice(0, 8).map((x) => (
                  <button key={x} type="button" className="chip px-2 py-1 text-xs" onClick={() => f("publico", x)} style={form.publico === x ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : undefined}>{x}</button>
                ))}
              </div>
              <input className="campo sm:col-span-2" placeholder={`Nome da turma (opcional: vira “${[mods.find((m) => m.id === form.modalidade_id)?.nome, form.publico].filter(Boolean).join(" ") || "Judô Kids"}”)`} value={form.nome || ""} onChange={(e) => f("nome", e.target.value)} aria-label="Nome da turma" />
              <select className="campo" value={form.professor_id || ""} onChange={(e) => f("professor_id", e.target.value)}>
                <option value="">Professor responsável…</option>
                {profs.map((p) => <option key={p.id} value={p.id}>{p.perfis?.nome} ({p.papel})</option>)}
              </select>
              <input className="campo" type="number" placeholder="Vagas (opcional)" value={form.vagas || ""} onChange={(e) => f("vagas", e.target.value)} />
              <select className="campo sm:col-span-2" value={form.tipo_turma || "normal"} onChange={(e) => f("tipo_turma", e.target.value)} aria-label="Tipo da turma">
                <option value="normal">Turma normal (com mensalidade)</option>
                <option value="social">🤝 Projeto social (sem mensalidade)</option>
              </select>
              <input className="campo sm:col-span-2" placeholder="Link do grupo do WhatsApp da turma (opcional): https://chat.whatsapp.com/..." value={form.whatsapp_grupo || ""} onChange={(e) => f("whatsapp_grupo", e.target.value)} />
              <label className="flex flex-wrap items-center gap-2 rounded-xl bg-painel2 p-3 text-sm sm:col-span-2">
                <input type="checkbox" checked={!!form.nova} onChange={(e) => f("nova", e.target.checked)} />
                <span>🆕 Destacar como <b>turma nova</b> (etiqueta “Nova” e um cartão no início de todo mundo) até</span>
                <input type="date" className="campo w-auto py-1" value={form.nova_ate || addDias(hojeISO(), 30)} onChange={(e) => { f("nova_ate", e.target.value); f("nova", true); }} aria-label="Destacar até" />
              </label>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button className="btn" onClick={salvarTurma}>Salvar</button><button className="btn-sec" onClick={() => setForm(null)}>Cancelar</button>
                {form.id && ctx.admin && <button className="btn-sec ml-auto text-erro" onClick={() => excluirTurma(form)}>🗑️ Excluir turma</button>}
              </div>
            </div>
          )}
          {ctx.admin && (
            <details className="rounded-2xl bg-painel p-4" open={!opcoesLocal.length || undefined}>
              <summary className="cursor-pointer font-semibold">📍 Locais de treino ({opcoesLocal.length})</summary>
              <p className="mt-1 text-sm text-suave">Cadastre os lugares uma vez e escolha em cada horário. O aluno vê o local com o link do Google Maps.</p>
              <ul className="mt-2 space-y-1">
                {locais.map((l, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl bg-painel2 px-3 py-2 text-sm">
                    <b>{l.nome}</b>{l.endereco && <span className="text-suave">{l.endereco}</span>}
                    {linkMaps({ ...ctx.academia, locais }, l.nome) && <a className="underline" href={linkMaps({ ...ctx.academia, locais }, l.nome)!} target="_blank" rel="noopener noreferrer">ver no Maps ↗</a>}
                    <button className="ml-auto text-suave underline" onClick={() => salvarLocais(locais.filter((_, k) => k !== i))}>tirar</button>
                  </li>
                ))}
                {!locais.length && opcoesLocal[0] && <li className="text-sm text-suave">Por enquanto vale o endereço da academia ({opcoesLocal[0].endereco || opcoesLocal[0].nome}).</li>}
              </ul>
              {novoLocal ? (
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  <input className="campo" placeholder="Nome (ex.: ATS — Três Rios)" value={novoLocal.nome} onChange={(e) => setNovoLocal({ ...novoLocal, nome: e.target.value })} />
                  <input className="campo" placeholder="Endereço (opcional)" value={novoLocal.endereco || ""} onChange={(e) => setNovoLocal({ ...novoLocal, endereco: e.target.value })} />
                  <input className="campo" placeholder="Link do Google Maps (opcional)" value={novoLocal.maps || ""} onChange={(e) => setNovoLocal({ ...novoLocal, maps: e.target.value })} />
                  <div className="flex gap-2 sm:col-span-3">
                    <button className="btn text-sm" onClick={() => novoLocal.nome.trim() ? salvarLocais([...locais, { nome: novoLocal.nome.trim(), endereco: novoLocal.endereco?.trim() || null, maps: novoLocal.maps?.trim() || null }]) : setMsg("Dê um nome ao local.")}>Salvar local</button>
                    <button className="btn-sec text-sm" onClick={() => setNovoLocal(null)}>Cancelar</button>
                  </div>
                  <p className="text-xs text-suave sm:col-span-3">No Google Maps: procure o lugar → Compartilhar → Copiar link. Sem link, o app procura pelo endereço.</p>
                </div>
              ) : <button className="btn-sec mt-2 text-sm" onClick={() => setNovoLocal({ nome: "", endereco: "", maps: "" })}>+ Novo local</button>}
            </details>
          )}
          <div className="space-y-3">
            {turmas.filter((t) => ctx.admin || t.professor_id === ctx.professorId).map((t) => {
              const m = mods.find((x) => x.id === t.modalidade_id);
              const h = hor[t.id] || {};
              return (
                <section key={t.id} id={`turma-${t.id}`} className={`scroll-mt-20 rounded-2xl bg-painel p-4 ${t.ativa ? "" : "opacity-60"}`} style={{ borderLeft: `5px solid ${m?.cor || "var(--cor)"}` }}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="flex flex-wrap items-center gap-2 text-2xl font-bold">{t.nome}{turmaNova(t) && <span className="chip text-xs" style={{ background: "#f59e0b", borderColor: "#f59e0b", color: "#111" }}>🆕 Nova</span>}</h2>
                      <p className="text-sm text-suave">{m?.nome} · {nomeProf(t.professor_id)}{t.publico ? ` · ${t.publico}` : ""}{t.tipo === "social" ? " · 🤝 projeto social (sem mensalidade)" : ""}</p>
                      {t.vagas && vagas[t.id] && (
                        <p className={`text-sm font-semibold ${vagas[t.id].lotada ? "text-alerta" : "text-ok"}`}>
                          {vagas[t.id].ocupadas}/{t.vagas} vagas ocupadas{vagas[t.id].lotada ? " · LOTADA" : ""}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <a className="btn text-sm" href={`/${ctx.academia.slug}/app/turmas/${t.id}?de=gestao`}>📊 Abrir turma</a>
                      <button className="btn-sec text-sm" onClick={() => setForm({ ...t, tipo: "turma", tipo_turma: t.tipo, nova: turmaNova(t) })}>Editar</button>
                      <button className="btn-sec text-sm" onClick={() => alternarTurma(t)}>{t.ativa ? "Desativar" : "Ativar"}</button>
                    </div>
                  </div>
                  <ul className="mt-3 space-y-1">
                    {(t.horarios || []).sort((a: any, b: any) => a.dia_semana - b.dia_semana || a.hora_inicio.localeCompare(b.hora_inicio)).map((x: any) => (
                      <li key={x.id} className="flex items-center justify-between rounded-xl bg-painel2 px-3 py-2 text-sm">
                        <span><b>{DIAS[x.dia_semana]}</b> {hora(x.hora_inicio)}–{hora(x.hora_fim)}{x.tipo_treino ? ` · ${x.tipo_treino}` : ""}
                          {x.local && <> · {linkMaps({ ...ctx.academia, locais }, x.local) ? <a className="underline" href={linkMaps({ ...ctx.academia, locais }, x.local)!} target="_blank" rel="noopener noreferrer">📍 {x.local}</a> : x.local}</>}
                          {x.vale_de && String(x.vale_de) > hojeISO() && <span className="text-suave"> · começa {dataBR(x.vale_de)}</span>}</span>
                        <button className="text-suave underline" onClick={() => apagarHorario(x.id)}>apagar</button>
                      </li>
                    ))}
                  </ul>
                  {(t.vagas || fila.some((x) => x.turma_id === t.id)) && (
                    <div className="mt-3 rounded-xl border border-linha p-3">
                      <p className="mb-2 text-sm font-semibold">⏳ Lista de espera ({fila.filter((x) => x.turma_id === t.id).length})</p>
                      <ol className="space-y-1">
                        {fila.filter((x) => x.turma_id === t.id).map((x, i) => {
                          const z = whatsapp(x.telefone, `Oi, ${primeiroNome(x.nome)}! Abriu uma vaga na turma ${t.nome} da ${ctx.academia.nome}. Ainda tem interesse?`);
                          return (
                            <li key={x.id} className="flex flex-wrap items-center gap-2 text-sm">
                              <span className="numero w-6">{i + 1}º</span>
                              <span className="flex-1">{x.nome} <span className="text-suave">desde {dataBR(x.criado_em)}{x.status === "chamado" ? " · já chamado" : ""}</span></span>
                              {z && <a href={z} target="_blank" className="underline" onClick={() => mudarFila(x.id, "chamado")}>Chamar</a>}
                              <button className="underline" onClick={() => mudarFila(x.id, "entrou")}>Entrou</button>
                              <button className="text-suave underline" onClick={() => mudarFila(x.id, "desistiu")}>Desistiu</button>
                            </li>
                          );
                        })}
                      </ol>
                      <div className="mt-2 flex gap-2">
                        <input className="campo text-sm" placeholder="Nome" value={novoFila[t.id]?.nome || ""} onChange={(e) => setNovoFila({ ...novoFila, [t.id]: { ...novoFila[t.id], nome: e.target.value } })} />
                        <input className="campo text-sm" placeholder="WhatsApp" value={novoFila[t.id]?.telefone || ""} onChange={(e) => setNovoFila({ ...novoFila, [t.id]: { ...novoFila[t.id], telefone: e.target.value } })} />
                        <button className="btn-sec text-sm" onClick={() => addFila(t.id)}>+ Fila</button>
                      </div>
                    </div>
                  )}
                  <div className="mt-3 space-y-2 rounded-xl border border-dashed border-linha p-3">
                    <p className="text-sm font-semibold">+ Horário</p>
                    <div className="flex flex-wrap gap-1" role="group" aria-label="Dias da semana">
                      {DIAS.map((d, i) => {
                        const on = (h.dias || []).includes(i);
                        return <button key={d} type="button" className="chip px-2.5 py-1.5 text-sm" aria-pressed={on} onClick={() => setHor({ ...hor, [t.id]: { ...h, dias: on ? h.dias.filter((x: number) => x !== i) : [...(h.dias || []), i] } })}
                          style={on ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : undefined}>{d.slice(0, 3)}</button>;
                      })}
                    </div>
                    <HorasRapidas atual={h.inicio} onEscolher={(v) => setHor({ ...hor, [t.id]: { ...h, inicio: v } })} />
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <CampoHora rotulo="Início (ex.: 19 ou 19h30)" valor={h.inicio || ""} onChange={(v) => setHor({ ...hor, [t.id]: { ...h, inicio: v } })} />
                      <select className="campo" value={h.outroFim ? "x" : String(h.dur || 60)} onChange={(e) => setHor({ ...hor, [t.id]: e.target.value === "x" ? { ...h, outroFim: true, fim: h.fim || (h.inicio ? somarMinutos(h.inicio, Number(h.dur || 60)) : "") } : { ...h, outroFim: false, dur: Number(e.target.value), fim: "" } })} aria-label="Duração">
                        {[45, 60, 75, 90, 120].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60) : ""}`}{h.inicio ? ` (até ${somarMinutos(h.inicio, m)})` : ""}</option>)}
                        <option value="x">Outro fim…</option>
                      </select>
                      {h.outroFim && <CampoHora rotulo="Fim" valor={h.fim} onChange={(v) => setHor({ ...hor, [t.id]: { ...h, fim: v } })} />}
                      <input className="campo" placeholder="Tipo (técnico, randori…)" value={h.tipo || ""} onChange={(e) => setHor({ ...hor, [t.id]: { ...h, tipo: e.target.value } })} aria-label="Tipo de treino" />
                      <select className="campo" value={h.local ?? (opcoesLocal.length === 1 ? opcoesLocal[0].nome : "")} onChange={(e) => setHor({ ...hor, [t.id]: { ...h, local: e.target.value } })} aria-label="Local">
                        <option value="">Local: o da academia</option>
                        {opcoesLocal.map((l) => <option key={l.nome} value={l.nome}>📍 {l.nome}</option>)}
                        <option value="__outro">Outro (escrever)…</option>
                      </select>
                      {h.local === "__outro" && <input className="campo" placeholder="Nome do local" value={h.localOutro || ""} onChange={(e) => setHor({ ...hor, [t.id]: { ...h, localOutro: e.target.value } })} />}
                      <label className="flex items-center gap-2 text-sm text-suave">Começa em <input type="date" className="campo w-auto py-1.5" value={h.vale_de || ""} onChange={(e) => setHor({ ...hor, [t.id]: { ...h, vale_de: e.target.value } })} aria-label="Começa em (opcional)" /></label>
                    </div>
                    <button className="btn-sec" onClick={() => addHorario(t.id)}>
                      {(h.dias || []).length && h.inicio ? `+ Adicionar ${(h.dias || []).map((d: number) => DIAS[d].slice(0, 3)).join(", ")} às ${h.inicio}${h.fim ? `–${h.fim}` : `–${somarMinutos(h.inicio, Number(h.dur || 60))}`}` : "+ Adicionar horário"}
                    </button>
                    {h.fim && h.inicio && duracaoMin(h.inicio, h.fim) <= 0 && <p className="text-xs text-alerta">O fim precisa ser depois do início.</p>}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      {/* ===== Modalidades ===== */}
      {aba === "modalidades" && (
        <>
          {ctx.admin && <button className="btn" onClick={() => editarModalidade()}>Nova modalidade</button>}
          {form?.tipo === "modalidade" && (
            <div className="space-y-3 rounded-2xl border border-linha bg-painel p-4">
              <div className="grid gap-2 sm:grid-cols-4">
                <input className="campo sm:col-span-2" placeholder="Nome (ex.: Jiu-jitsu, Boxe, MMA)" value={form.nome || ""}
                  onChange={(e) => { const nome = e.target.value; setForm((x: any) => ({ ...x, nome, ...(!x.id && (!x.icone || x.icone === iconeDaArte(x.nome)) ? { icone: iconeDaArte(nome) } : {}) })); }} />
                <input className="campo" placeholder="Ícone (emoji)" value={form.icone || ""} onChange={(e) => f("icone", e.target.value)} aria-label="Ícone (emoji)" />
                <input type="color" className="h-12 w-full rounded-xl" value={form.cor || "#7c3aed"} onChange={(e) => f("cor", e.target.value)} aria-label="Cor" />
                <div className="flex flex-wrap gap-1.5 sm:col-span-4" aria-label="Ícones prontos">
                  {ICONES_MODALIDADE.map((i) => (
                    <button key={i} type="button" className="rounded-xl border-2 px-2.5 py-1 text-2xl" onClick={() => f("icone", i)}
                      style={{ borderColor: form.icone === i ? "var(--cor)" : "var(--color-linha)" }} aria-label={`Usar o ícone ${i}`}>{i}</button>
                  ))}
                </div>
                <input className="campo sm:col-span-4" placeholder="Descrição curta" value={form.descricao || ""} onChange={(e) => f("descricao", e.target.value)} />
              </div>
              <EditorFaixas nome={form.nome} faixas={form.faixas || []} onFaixas={(l) => f("faixas", l)} estilo={form.estilo_grau || ""} onEstilo={(e) => f("estilo_grau", e)}
                grausMax={form.graus_max ?? 4} onGraus={(n) => f("graus_max", n)} estiloAcademia={ctx.academia.estilo_grau}
                onModelo={(m) => { if (!form.nome?.trim() && m.arte) setForm((x: any) => ({ ...x, nome: m.arte, icone: m.icone })); }} />
              <div className="flex flex-wrap gap-2"><button className="btn" onClick={salvarModalidade}>Salvar</button><button className="btn-sec" onClick={() => setForm(null)}>Cancelar</button>
                {form.id && <button className="btn-sec ml-auto text-erro" onClick={() => excluirModalidade(form)}>🗑️ Excluir modalidade</button>}</div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {mods.map((m) => (
              <section key={m.id} className="rounded-2xl bg-painel p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-2xl font-bold">{m.icone} {m.nome}</h2>
                  {ctx.admin && <button className="btn-sec text-sm" onClick={() => editarModalidade(m)}>Editar</button>}
                </div>
                <div className="mt-3 space-y-1.5">
                  {!(m.graduacoes || []).length && <p className="text-sm text-suave">🚫 Sem faixa: os alunos aparecem sem graduação.</p>}
                  {(m.graduacoes || []).map((g: string, i: number) => {
                    const r = regras[m.id + "|" + g];
                    const ultima = i === (m.graduacoes || []).length - 1;
                    return (
                      <div key={g} className="grid grid-cols-[5rem_1fr] items-center gap-2 text-sm sm:grid-cols-[5rem_1fr_auto]">
                        <span>{g}</span><Faixa cor={m.cores_graduacoes?.[i]} faixa={g} modalidade={m.nome} graus={0} altura={8} />
                        {!ultima && ctx.admin && (
                          <span className="col-span-2 flex items-center gap-1 text-xs text-suave sm:col-span-1">
                            <input className="campo w-14 px-1 py-1 text-center" type="number" defaultValue={r?.min_aulas ?? ""} placeholder="—" onBlur={(e) => salvarRegra(m.id, g, "min_aulas", e.target.value)} aria-label={`Aulas mínimas na ${g}`} /> aulas
                            <input className="campo w-12 px-1 py-1 text-center" type="number" defaultValue={r?.min_meses ?? ""} placeholder="—" onBlur={(e) => salvarRegra(m.id, g, "min_meses", e.target.value)} aria-label={`Meses mínimos na ${g}`} /> meses
                          </span>
                        )}
                      </div>
                    );
                  })}
                  {ctx.admin && <p className="pt-1 text-xs text-suave">Aulas e meses mínimos em cada faixa: quando o aluno completa, o professor recebe “pronto para graduar”.</p>}
                </div>
              </section>
            ))}
          </div>
        </>
      )}

      {/* ===== Professores ===== */}
      {aba === "equipe" && (
        <>
          {ctx.admin ? (
            <div className="flex flex-wrap gap-2">
              <button className="btn" onClick={() => setForm({ tipo: "prof", papel: "professor", modalidades: [] })}>Novo professor</button>
              <button className="btn-sec" onClick={() => setForm({ tipo: "prof", papel: "professor", modalidades: [], promover: true })}>Tornar um aluno professor</button>
              {!euProf?.ativo && <button className="btn-sec" onClick={() => setForm({ tipo: "eu", modalidades: mods.length === 1 ? [mods[0].id] : [] })}>🙋 Eu dou aula aqui</button>}
            </div>
          ) : <p className="text-suave">Só o admin cadastra professores.</p>}
          {form?.tipo === "eu" && (
            <div className="space-y-3 rounded-2xl border border-linha bg-painel p-4">
              <p className="font-semibold">🙋 Entrar na equipe de professores como <b>{ctx.perfil?.nome}</b></p>
              <p className="text-sm text-suave">Usa o seu próprio cadastro e login: não precisa de convite nem de senha nova. Você continua admin{ctx.master ? " e master" : ""}.</p>
              <div className="flex flex-wrap gap-2">
                {mods.map((m) => {
                  const on = form.modalidades.includes(m.id);
                  return <button key={m.id} type="button" className="chip" style={on ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}
                    onClick={() => f("modalidades", on ? form.modalidades.filter((x: string) => x !== m.id) : [...form.modalidades, m.id])}>{on ? "✓ " : ""}{m.icone} {m.nome}</button>;
                })}
              </div>
              <div className="flex gap-2"><button className="btn" onClick={() => meAdicionarProfessor(form.modalidades)}>Sou professor daqui</button><button className="btn-sec" onClick={() => setForm(null)}>Cancelar</button></div>
            </div>
          )}
          {form?.tipo === "prof" && (
            <div className="grid gap-2 rounded-2xl border border-linha bg-painel p-4 sm:grid-cols-2">
              {form.promover ? (
                <select className="campo sm:col-span-2" value={form.perfil_id || ""} onChange={(e) => f("perfil_id", e.target.value)}>
                  <option value="" disabled>Escolha o aluno…</option>
                  {alunos.map((a) => <option key={a.perfil_id} value={a.perfil_id}>{a.perfis?.nome}</option>)}
                </select>
              ) : (
                <>
                  <input className="campo" placeholder="Nome" onChange={(e) => f("nome", e.target.value)} />
                  <input className="campo" type="email" placeholder="E-mail (opcional)" onChange={(e) => f("email", e.target.value)} />
                  <p className="text-xs text-suave sm:col-span-2">Sem e-mail? Tudo bem: ao salvar sai um link de convite para mandar no WhatsApp. A pessoa confirma que é ela e entra com o Google.</p>
                </>
              )}
              <input className="campo" placeholder="WhatsApp público (5524999999999)" onChange={(e) => f("whatsapp", e.target.value)} />
              {(() => { const m = mods.find((x) => x.id === (form.modalidades || [])[0]) || mods[0]; return m?.graduacoes?.length
                ? <SeletorGraduacao key={m.id} faixas={m.graduacoes} grausMax={m.graus_max ?? 4} valor={form.graduacao} onChange={(t) => f("graduacao", t)} />
                : <input className="campo" placeholder="Graduação (ex.: faixa preta 2º dan)" onChange={(e) => f("graduacao", e.target.value)} />; })()}
              <input className="campo sm:col-span-2" placeholder="Mini bio (aparece na página pública)" onChange={(e) => f("bio", e.target.value)} />
              <select className="campo" value={form.papel} onChange={(e) => f("papel", e.target.value)}>
                <option value="professor">Professor (só as turmas dele)</option>
                <option value="admin_professor">Admin e professor</option>
                <option value="admin">Só admin (gerencia, não dá aula)</option>
              </select>
              <div className="flex flex-wrap gap-2">
                {mods.map((m) => {
                  const on = form.modalidades.includes(m.id);
                  return <button key={m.id} type="button" className="chip" style={on ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}
                    onClick={() => f("modalidades", on ? form.modalidades.filter((x: string) => x !== m.id) : [...form.modalidades, m.id])}>{on ? "✓ " : ""}{m.nome}</button>;
                })}
              </div>
              <div className="flex gap-2 sm:col-span-2"><button className="btn" onClick={salvarProfessor}>Salvar</button><button className="btn-sec" onClick={() => setForm(null)}>Cancelar</button></div>
            </div>
          )}
          <Equipe linhas={profs} mods={mods} acad={acad} recarregar={carregar} />
          {professores.length === 0 && <p className="text-suave">Nenhum professor cadastrado ainda.</p>}
        </>
      )}
    </div>
  );
}
