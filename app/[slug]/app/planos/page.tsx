"use client";
import { comDesfazer, useMsg } from "@/lib/toast";
import { useEffect, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { DIAS_CURTOS, dataBR, hojeISO } from "@/lib/util";
import { minhasTurmas } from "@/lib/turmas";
import { BancoTreinos } from "./BancoTreinos";

const TIPOS = ["Aquecimento", "Taiso", "Ukemi", "Técnica", "Uchikomi", "Nage-komi", "Drill", "Jogo", "Rola", "Randori", "Físico", "Volta à calma"];

// Estruturas prontas (dá para mudar tudo depois)
const MODELOS: { nome: string; titulo: string; blocos: { tipo: string; minutos: number; texto: string }[] }[] = [
  { nome: "Judô 60 min", titulo: "Judô — aula de 60 min", blocos: [
    { tipo: "Taiso", minutos: 10, texto: "Aquecimento, mobilidade e deslocamentos (tai sabaki)" },
    { tipo: "Ukemi", minutos: 10, texto: "Mae, ushiro, yoko ukemi e zenpo kaiten — ninguém projeta sem ukemi" },
    { tipo: "Técnica", minutos: 20, texto: "Técnica do dia: explicação, uchikomi e nage-komi" },
    { tipo: "Randori", minutos: 15, texto: "Randori ou jogo de pegada (kids)" },
    { tipo: "Volta à calma", minutos: 5, texto: "Alongamento, recado e saudação" },
  ] },
  { nome: "Kids 45 min", titulo: "Kids — aula de 45 min", blocos: [
    { tipo: "Jogo", minutos: 10, texto: "Jogo de aquecimento (pega-pega do jacaré, coelhinho e canguru)" },
    { tipo: "Ukemi", minutos: 8, texto: "Rolamentos e quedas, com brincadeira" },
    { tipo: "Técnica", minutos: 12, texto: "Uma técnica simples, em dupla" },
    { tipo: "Jogo", minutos: 10, texto: "Jogo de luta (rei do tatame, tartaruga)" },
    { tipo: "Volta à calma", minutos: 5, texto: "Roda, recado e saudação" },
  ] },
  { nome: "Jiu-jitsu 75 min", titulo: "Jiu-jitsu — aula de 75 min", blocos: [
    { tipo: "Aquecimento", minutos: 10, texto: "Fuga de quadril, rolamentos, ponte" },
    { tipo: "Técnica", minutos: 25, texto: "Posição do dia + 2 variações" },
    { tipo: "Drill", minutos: 10, texto: "Repetição em tempo" },
    { tipo: "Rola", minutos: 25, texto: "Rola específico e rola livre" },
    { tipo: "Volta à calma", minutos: 5, texto: "Alongamento" },
  ] },
  { nome: "Muay Thai 60 min", titulo: "Muay Thai — aula de 60 min", blocos: [
    { tipo: "Aquecimento", minutos: 10, texto: "Corda, sombra e mobilidade" },
    { tipo: "Técnica", minutos: 20, texto: "Combinação do dia na manopla" },
    { tipo: "Drill", minutos: 15, texto: "Saco: 5 rounds de 2 min" },
    { tipo: "Físico", minutos: 10, texto: "Circuito" },
    { tipo: "Volta à calma", minutos: 5, texto: "Alongamento" },
  ] },
];
const TIPO_DO_BANCO: Record<string, string> = { Aquecimento: "Aquecimento", Jogo: "Jogo", Drill: "Drill", "Técnica": "Técnica", "Físico": "Físico", Randori: "Randori", "Volta à calma": "Volta à calma" };

// Planos de aula: monte uma vez, reaproveite sempre
export default function Planos() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const [lista, setLista] = useState<any[]>([]);
  const [turmas, setTurmas] = useState<any[]>([]);
  const [tecnicas, setTecnicas] = useState<any[]>([]);
  const [form, setForm] = useState<any>(null);
  const [filtro, setFiltro] = useState("proximos");
  const [doBanco, setDoBanco] = useState(false);
  const [repetir, setRepetir] = useState<any>(null);
  const [msg, setMsg] = useMsg();

  async function carregar() {
    const { data } = await sb.from("planos_aula").select("*, turmas(nome)").eq("academia_id", ctx.academia.id).order("data", { ascending: true, nullsFirst: false });
    setLista(data || []);
  }
  useEffect(() => {
    carregar();
    sb.from("turmas").select("id, nome, modalidade_id, professor_id, horarios(dia_semana)").eq("academia_id", ctx.academia.id).eq("ativa", true).order("nome").then(({ data }) => setTurmas(minhasTurmas(ctx, data || [])));
    sb.from("tecnicas").select("id, nome, nome_original, modalidade_id, faixa").eq("academia_id", ctx.academia.id).order("ordem").then(({ data }) => setTecnicas(data || []));
  }, []); // eslint-disable-line

  const novoBloco = () => ({ tipo: "Técnica", minutos: 15, texto: "" });
  const total = (b: any[]) => (b || []).reduce((s, x) => s + Number(x.minutos || 0), 0);
  const hoje = hojeISO();

  async function salvar() {
    if (!form.titulo) return setMsg("Dê um título ao plano.");
    const dados = {
      academia_id: ctx.academia.id, turma_id: form.turma_id || null, data: form.data || null, titulo: form.titulo,
      blocos: form.blocos, tecnicas: form.tecnicas || [], visivel_alunos: form.visivel_alunos !== false, autor_id: ctx.membroId,
    };
    const { error } = form.id ? await sb.from("planos_aula").update(dados).eq("id", form.id) : await sb.from("planos_aula").insert(dados);
    setMsg(error ? error.message : "Plano salvo.");
    setForm(null); setDoBanco(false); carregar();
  }
  function apagar(p: any) {
    const antes = lista;
    setLista((l) => l.filter((x) => x.id !== p.id));
    comDesfazer("Plano de aula apagado.", () => sb.from("planos_aula").delete().eq("id", p.id), { aoDesfazer: () => setLista(antes) });
  }

  // Próximas datas da turma (pelos dias dos horários) depois da data do plano
  function proximasDatas(p: any, semanas: number) {
    const t = turmas.find((x) => x.id === p.turma_id);
    const dias = new Set((t?.horarios || []).map((h: any) => h.dia_semana));
    if (!dias.size) return [];
    const ini = new Date((p.data && p.data >= hoje ? p.data : hoje) + "T12:00:00");
    const out: string[] = [];
    for (let i = 1; i <= semanas * 7; i++) {
      const d = new Date(ini.getTime() + i * 86400000);
      if (dias.has(d.getDay())) out.push(d.toISOString().slice(0, 10));
    }
    return out;
  }
  async function confirmarRepeticao() {
    const p = repetir.plano;
    const datas = proximasDatas(p, Number(repetir.semanas));
    const ja = new Set(lista.filter((x) => x.turma_id === p.turma_id).map((x) => x.data));
    const novas = datas.filter((d) => !ja.has(d));
    if (!novas.length) { setRepetir(null); return setMsg("Essas datas já têm plano."); }
    const { error } = await sb.from("planos_aula").insert(novas.map((d) => ({
      academia_id: ctx.academia.id, turma_id: p.turma_id, data: d, titulo: p.titulo, blocos: p.blocos, tecnicas: p.tecnicas || [],
      visivel_alunos: p.visivel_alunos !== false, autor_id: ctx.membroId,
    })));
    setMsg(error ? error.message : `Plano copiado para ${novas.length} aula(s): ${novas.slice(0, 4).map((d) => dataBR(d).slice(0, 5)).join(", ")}${novas.length > 4 ? "…" : ""}`);
    setRepetir(null); carregar();
  }

  const filtrada = lista.filter((p) => filtro === "modelos" ? !p.data : filtro === "proximos" ? p.data && p.data >= hoje : p.data && p.data < hoje);
  const turmaForm = turmas.find((t) => t.id === form?.turma_id);
  const tecDisp = tecnicas.filter((t) => !turmaForm || t.modalidade_id === turmaForm.modalidade_id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-extrabold">Planos de aula</h1>
        <button className="btn" onClick={() => setForm({ data: hoje, blocos: [{ tipo: "Aquecimento", minutos: 10, texto: "" }, novoBloco()], tecnicas: [] })}>Novo plano</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-suave">Começar de um modelo pronto:</span>
        {MODELOS.map((m) => (
          <button key={m.nome} className="chip py-1.5" onClick={() => setForm({ data: hoje, titulo: m.titulo, blocos: m.blocos.map((b) => ({ ...b })), tecnicas: [] })}>{m.nome}</button>
        ))}
      </div>
      {msg && <p className="rounded-xl bg-painel p-3 text-sm" role="status">{msg} <button className="ml-2 underline" onClick={() => setMsg("")}>ok</button></p>}

      <div className="flex gap-1 overflow-x-auto rounded-2xl bg-painel p-1">
        {[["proximos", "Próximos"], ["modelos", "Modelos"], ["passados", "Já dados"], ["banco", "🎲 Banco de treinos"]].map(([k, v]) => (
          <button key={k} onClick={() => setFiltro(k)} className={`flex-1 whitespace-nowrap rounded-xl px-2 py-2 text-sm font-semibold ${filtro === k ? "bg-painel2" : "text-suave"}`}>{v}</button>
        ))}
      </div>

      {form && (
        <section className="space-y-3 rounded-2xl border border-linha bg-painel p-4">
          <div className="grid gap-2 sm:grid-cols-3">
            <input className="campo sm:col-span-3" placeholder="Título (ex.: Pesado: passagem e rola)" value={form.titulo || ""} onChange={(e) => setForm({ ...form, titulo: e.target.value })} />
            <select className="campo" value={form.turma_id || ""} onChange={(e) => setForm({ ...form, turma_id: e.target.value })}>
              <option value="">Sem turma (modelo)</option>
              {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
            <input type="date" className="campo" value={form.data || ""} onChange={(e) => setForm({ ...form, data: e.target.value })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.visivel_alunos !== false} onChange={(e) => setForm({ ...form, visivel_alunos: e.target.checked })} /> Alunos podem ver</label>
          </div>
          {form.blocos.map((b: any, i: number) => (
            <div key={i} className="grid grid-cols-[1fr_5rem_auto] gap-2 rounded-xl bg-painel2 p-2 sm:grid-cols-[10rem_5rem_1fr_auto]">
              <select className="campo" value={b.tipo} onChange={(e) => { const l = [...form.blocos]; l[i] = { ...b, tipo: e.target.value }; setForm({ ...form, blocos: l }); }} aria-label="Tipo">
                {Array.from(new Set([...TIPOS, b.tipo])).map((t) => <option key={t}>{t}</option>)}
              </select>
              <input className="campo" type="number" value={b.minutos} aria-label="Minutos" onChange={(e) => { const l = [...form.blocos]; l[i] = { ...b, minutos: e.target.value }; setForm({ ...form, blocos: l }); }} />
              <input className="campo col-span-3 sm:col-span-1" placeholder="O que fazer" value={b.texto} onChange={(e) => { const l = [...form.blocos]; l[i] = { ...b, texto: e.target.value }; setForm({ ...form, blocos: l }); }} />
              <span className="flex items-center gap-1">
                <button className="px-1 text-suave" aria-label="Subir bloco" disabled={!i} onClick={() => { const l = [...form.blocos]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; setForm({ ...form, blocos: l }); }}>↑</button>
                <button className="px-1 text-suave" aria-label="Remover bloco" onClick={() => setForm({ ...form, blocos: form.blocos.filter((_: any, k: number) => k !== i) })}>✕</button>
              </span>
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex gap-2">
              <button className="btn-sec text-sm" onClick={() => setForm({ ...form, blocos: [...form.blocos, novoBloco()] })}>+ Bloco</button>
              <button className="btn-sec text-sm" onClick={() => setDoBanco(!doBanco)}>🎲 Do banco de treinos</button>
            </span>
            <span className="numero text-lg">{total(form.blocos)} min</span>
          </div>
          {doBanco && (
            <div className="rounded-2xl bg-painel2 p-3">
              <BancoTreinos onEscolher={(x) => setForm((f: any) => ({ ...f, blocos: [...f.blocos, { tipo: TIPO_DO_BANCO[x.tipo] || "Drill", minutos: x.minutos || 10, texto: `${x.titulo}${x.descricao ? ` — ${x.descricao}` : ""}` }] }))} />
            </div>
          )}
          {tecDisp.length > 0 && (
            <div>
              <p className="rotulo">Técnicas da aula</p>
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                {tecDisp.map((t) => {
                  const on = (form.tecnicas || []).includes(t.id);
                  return <button key={t.id} className="chip text-xs" style={on ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}
                    onClick={() => setForm({ ...form, tecnicas: on ? form.tecnicas.filter((x: string) => x !== t.id) : [...(form.tecnicas || []), t.id] })}>{t.nome_original || t.nome}</button>;
                })}
              </div>
            </div>
          )}
          <div className="flex gap-2"><button className="btn" onClick={salvar}>Salvar plano</button><button className="btn-sec" onClick={() => { setForm(null); setDoBanco(false); }}>Cancelar</button></div>
        </section>
      )}

      {repetir && (
        <section className="space-y-2 rounded-2xl border-2 bg-painel p-4" style={{ borderColor: "var(--cor)" }}>
          <p className="font-semibold">📅 Repetir “{repetir.plano.titulo}” nas próximas aulas da turma</p>
          <label className="flex flex-wrap items-center gap-2 text-sm">Pelas próximas
            <select className="campo w-auto py-1" value={repetir.semanas} onChange={(e) => setRepetir({ ...repetir, semanas: e.target.value })}>
              {[1, 2, 3, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n} semana{n > 1 ? "s" : ""}</option>)}
            </select>
          </label>
          <p className="text-sm text-suave">Aulas: {proximasDatas(repetir.plano, Number(repetir.semanas)).map((d) => `${DIAS_CURTOS[new Date(d + "T12:00:00").getDay()]} ${dataBR(d).slice(0, 5)}`).join(" · ") || "a turma não tem horários"}</p>
          <div className="flex gap-2"><button className="btn" onClick={confirmarRepeticao}>Copiar para essas aulas</button><button className="btn-sec" onClick={() => setRepetir(null)}>Cancelar</button></div>
        </section>
      )}

      {filtro === "banco" ? <BancoTreinos /> : (
        <ul className="space-y-3">
          {filtrada.map((p) => (
            <li key={p.id} className="rounded-2xl bg-painel p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xl font-bold">{p.titulo}</p>
                  <p className="text-sm text-suave">{p.data ? dataBR(p.data) : "Modelo"}{p.turmas?.nome ? ` · ${p.turmas.nome}` : ""} · {total(p.blocos)} min{p.visivel_alunos ? "" : " · 🔒"}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-sm">
                  <button className="underline" onClick={() => setForm({ ...p, id: undefined, data: hoje, titulo: p.titulo })}>Usar de novo</button>
                  {p.turma_id && <button className="underline" onClick={() => setRepetir({ plano: p, semanas: 4 })}>📅 Repetir</button>}
                  <button className="underline" onClick={() => setForm({ ...p })}>Editar</button>
                  <button className="text-suave underline" onClick={() => apagar(p)}>Apagar</button>
                </div>
              </div>
              <ol className="mt-2 space-y-1 text-sm">
                {(p.blocos || []).map((b: any, i: number) => <li key={i}><b className="numero">{b.minutos}′</b> {b.tipo}{b.texto ? <span className="text-suave"> — {b.texto}</span> : null}</li>)}
              </ol>
              {(p.tecnicas || []).length > 0 && (
                <p className="mt-2 text-sm text-suave">🥋 {(p.tecnicas || []).map((id: string) => { const t = tecnicas.find((x) => x.id === id); return t?.nome_original || t?.nome; }).filter(Boolean).join(", ")}</p>
              )}
            </li>
          ))}
          {!filtrada.length && <p className="text-suave">Nenhum plano aqui. Comece por um modelo pronto lá em cima.</p>}
        </ul>
      )}
    </div>
  );
}
