"use client";
import { useMsg } from "@/lib/toast";
import { MuralTurma } from "@/components/MuralTurma";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { useSearchParams } from "next/navigation";
import { supabaseNavegador } from "@/lib/supabase/client";
import { Avatar } from "@/components/Avatar";
import { PreCheckin } from "@/components/PreCheckin";
import { DIAS, addDias, hojeISO, hora, primeiroNome } from "@/lib/util";
import { Esqueleto } from "@/components/Esqueleto";
import { linkMaps, proximasAulas, turmaNova } from "@/lib/horarios";
import { toast } from "@/lib/toast";

// Uma turma: horários, professor, próxima aula (com "vou nessa aula") e colegas
export default function Turma({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const [t, setT] = useState<any>(null);
  const [prof, setProf] = useState<any>(null);
  const [colegas, setColegas] = useState<any[]>([]);
  const [meuNaTurma, setMeuNaTurma] = useState<string | null>(null);
  const [meusNaTurma, setMeusNaTurma] = useState<string[]>([]);
  const [freq, setFreq] = useState<any[]>([]);
  const [recado, setRecado] = useState<any>(null);
  const [textoRecado, setTextoRecado] = useState("");
  const [msg, setMsg] = useMsg();
  const deGestao = useSearchParams().get("de") === "gestao";

  useEffect(() => {
    (async () => {
      const [{ data }, { data: p }, { data: c }] = await Promise.all([
        sb.from("turmas").select("*, modalidades(nome, cor), horarios(*)").eq("id", id).maybeSingle(),
        sb.rpc("professor_da_turma", { p_turma: id }),
        sb.rpc("colegas_da_turma", { p_turma: id }),
      ]);
      setT(data);
      setProf(p?.[0] || null);
      setColegas(c || []);
      const meus = (c || []).filter((x: any) => ctx.meusAlunos.some((m) => m.id === x.membro_id)).map((x: any) => x.membro_id);
      setMeuNaTurma(meus[0] || null); setMeusNaTurma(meus);
      if (ctx.equipe) sb.rpc("presenca_turma", { p_turma: id }).then(({ data: f }) => setFreq(f || []));
    })();
  }, [id]); // eslint-disable-line

  // aulas canceladas daqui para frente (para mostrar e para pular na "próxima aula")
  const [canceladas, setCanceladas] = useState<any[]>([]);
  const [cancelando, setCancelando] = useState<string | null>(null);
  async function carregarCanceladas() {
    const { data } = await sb.from("aulas").select("id, data, hora_inicio, observacao, status").eq("turma_id", id).eq("status", "cancelada").gte("data", hojeISO());
    setCanceladas(data || []);
  }
  useEffect(() => { carregarCanceladas(); }, [id]); // eslint-disable-line
  const ehCancelada = (x: any) => canceladas.find((c) => c.data === x.dia && String(c.hora_inicio).slice(0, 5) === String(x.hora_inicio).slice(0, 5));

  // recado da próxima aula
  useEffect(() => {
    if (!t) return;
    const ps = proximasAulas(t.horarios || []);
    if (!ps[0]) return;
    sb.from("recados_aula").select("*").eq("turma_id", id).eq("data", ps[0].dia).maybeSingle().then(({ data }) => { setRecado(data || { data: ps[0].dia }); setTextoRecado(data?.texto || ""); });
  }, [t?.id]); // eslint-disable-line

  // cancelar a aula: o banco avisa a turma inteira (e os responsáveis) na hora
  async function cancelarAula(x: any) {
    const motivo = prompt(`Cancelar a aula de ${String(x.dia).split("-").reverse().slice(0, 2).join("/")} às ${hora(x.hora_inicio)}?\n\nA turma (e os responsáveis) recebem o aviso no celular na hora. Motivo (opcional):`, "");
    if (motivo == null) return;
    setCancelando(x.dia);
    const { error } = await sb.from("aulas").upsert({ turma_id: id, horario_id: x.id, data: x.dia, hora_inicio: x.hora_inicio, hora_fim: x.hora_fim, tipo_treino: x.tipo_treino || null, status: "cancelada", observacao: motivo.trim() || null }, { onConflict: "turma_id,data,hora_inicio" });
    setCancelando(null);
    if (error) return toast(error.message, { tipo: "erro" });
    toast("Aula cancelada. A turma foi avisada 🚫", { tipo: "ok" });
    carregarCanceladas();
  }
  async function desfazerCancelamento(c: any) {
    const { error } = await sb.from("aulas").update({ status: "normal" }).eq("id", c.id);
    if (error) return toast(error.message, { tipo: "erro" });
    toast("Aula de volta ✓ (avise a turma no grupo, se precisar)", { tipo: "ok" });
    carregarCanceladas();
  }
  async function salvarRecado() {
    if (!recado) return;
    const r = textoRecado.trim()
      ? await sb.from("recados_aula").upsert({ academia_id: ctx.academia.id, turma_id: id, data: recado.data, texto: textoRecado.trim(), criado_por: ctx.membroId }, { onConflict: "turma_id,data" })
      : await sb.from("recados_aula").delete().eq("turma_id", id).eq("data", recado.data);
    setMsg(r.error ? r.error.message : textoRecado.trim() ? "Recado salvo. Os alunos recebem na véspera, às 18h." : "Recado apagado.");
    setRecado({ ...recado, texto: textoRecado.trim() || null });
  }

  if (!t) return <Esqueleto tipo="ficha" />;

  // próxima aula desta turma (respeita "começa em"; aula cancelada aparece marcada)
  const hoje = hojeISO();
  const proximas = proximasAulas(t.horarios || []);
  const proxima = proximas[0];
  const cancProx = proxima ? ehCancelada(proxima) : null;
  const longe = proxima && proxima.dia > addDias(hoje, 6);
  const mapsProx = proxima ? linkMaps(ctx.academia, proxima.local) : null;
  const ddmm = (d: string) => String(d).split("-").reverse().slice(0, 2).join("/");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {deGestao
          ? <Link href={`/${ctx.academia.slug}/app/gestao#turma-${t.id}`} className="text-sm text-suave">← {ctx.admin ? "Turmas e equipe" : "Minhas turmas"}</Link>
          : <Link href={`/${ctx.academia.slug}/app/turmas`} className="text-sm text-suave">← Turmas</Link>}
        {(ctx.admin || (ctx.equipe && t.professor_id === ctx.professorId)) && (
          <Link href={`/${ctx.academia.slug}/app/gestao?editar=${t.id}`} className="btn-sec py-1.5 text-sm">✏️ Editar turma</Link>
        )}
      </div>
      <div>
        <p className="text-sm uppercase tracking-wide text-suave">{t.modalidades?.nome}</p>
        <h1 className="flex flex-wrap items-center gap-2 text-4xl font-extrabold">{t.nome}{turmaNova(t) && <span className="chip text-sm" style={{ background: "#f59e0b", borderColor: "#f59e0b", color: "#111" }}>🆕 Nova</span>}</h1>
        {t.publico && <p className="text-suave">{t.publico}</p>}
        {prof && (
          <p className="mt-2 flex items-center gap-2 text-sm"><Avatar foto={prof.foto_url} nome={prof.nome} tamanho={28} mostrarFaixa={false} /> Professor(a): <b>{prof.nome}</b></p>
        )}
      </div>

      {t.whatsapp_grupo && (meuNaTurma || ctx.equipe) && (
        <a href={t.whatsapp_grupo} target="_blank" rel="noopener" className="flex items-center justify-center gap-2 rounded-2xl p-4 font-semibold text-white" style={{ background: "#25D366" }}>
          💬 Entrar no grupo da turma no WhatsApp
        </a>
      )}

      {proxima && (
        <section className="rounded-2xl p-5 text-white" style={{ background: t.modalidades?.cor || "var(--cor)" }}>
          <p className="text-sm opacity-90">{longe ? "Primeira aula" : "Próxima aula"}</p>
          <p className={`numero text-3xl font-bold ${cancProx ? "line-through opacity-70" : ""}`}>{proxima.dia === hoje ? "Hoje" : DIAS[proxima.dia_semana]}{longe || proxima.dia !== hoje ? ` ${ddmm(proxima.dia)}` : ""} · {hora(proxima.hora_inicio)}–{hora(proxima.hora_fim)}</p>
          {cancProx && <p className="mt-1 rounded-lg bg-black/30 p-2 font-semibold">🚫 Aula cancelada{cancProx.observacao ? `: ${cancProx.observacao}` : ""}</p>}
          {proxima.tipo_treino && <p>Treino {proxima.tipo_treino}</p>}
          {(proxima.local || mapsProx) && (
            mapsProx ? <a href={mapsProx} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 font-semibold underline">📍 {proxima.local || ctx.academia.nome} · abrir no Maps ↗</a>
              : <p>📍 {proxima.local}</p>
          )}
          {recado?.texto && <p className="mt-2 rounded-lg bg-black/20 p-2 text-sm">📌 {recado.texto}</p>}
          {ctx.equipe && !cancProx && (
            <button className="mt-3 rounded-xl bg-black/25 px-3 py-2 text-sm font-semibold hover:bg-black/35" disabled={cancelando === proxima.dia} onClick={() => cancelarAula(proxima)}>🚫 Cancelar esta aula e avisar a turma</button>
          )}
          {ctx.equipe && cancProx && <button className="mt-3 rounded-xl bg-black/25 px-3 py-2 text-sm font-semibold" onClick={() => desfazerCancelamento(cancProx)}>↩️ Desfazer cancelamento</button>}
          {!cancProx && meuNaTurma && ctx.academia.modulos?.pre_checkin !== false && (
            meusNaTurma.map((id) => {
              const al = ctx.meusAlunos.find((m) => m.id === id);
              return <PreCheckin key={id} academiaId={ctx.academia.id} horarioId={proxima.id} data={proxima.dia} membroId={id} claro
                nome={ctx.meusAlunos.length > 1 || !al?.eu ? (al?.apelido || al?.nome || "").split(" ")[0] : null} />;
            })
          )}
        </section>
      )}

      <MuralTurma turmaId={id} />

      {ctx.equipe && recado && (
        <section className="space-y-2 rounded-2xl bg-painel p-4">
          <h2 className="text-xl font-bold">📌 Recado para a próxima aula ({String(recado.data).split("-").reverse().slice(0, 2).join("/")})</h2>
          <textarea className="campo min-h-16" placeholder="Ex.: Amanhã tem prova de faixa — tragam a faixa e a carteirinha. / Tragam a ficha do campeonato." value={textoRecado} onChange={(e) => setTextoRecado(e.target.value)} />
          <div className="flex items-center gap-2"><button className="btn text-sm" onClick={salvarRecado}>Salvar recado</button>{msg && <span className="text-sm text-suave">{msg}</span>}</div>
          <p className="text-xs text-suave">Na véspera às 18h: os alunos (e responsáveis) recebem o recado e você recebe quantos confirmaram presença.</p>
        </section>
      )}

      {ctx.equipe && freq.length > 0 && (
        <section className="rounded-2xl bg-painel p-4">
          <h2 className="mb-1 text-xl font-bold">📊 Presença nas últimas aulas</h2>
          <p className="mb-3 text-sm text-suave">Média: <b>{Math.round(freq.reduce((s2, f) => s2 + (f.matriculados ? (100 * f.presentes) / f.matriculados : 0), 0) / freq.length)}%</b> da turma por aula</p>
          <div className="flex h-36 items-end gap-1 overflow-x-auto">
            {freq.map((f) => {
              const pct = f.matriculados ? Math.round((100 * f.presentes) / f.matriculados) : 0;
              return (
                <div key={f.data} className="flex min-w-[18px] flex-1 flex-col items-center gap-1" title={`${String(f.data).split("-").reverse().join("/")}: ${f.presentes} de ${f.matriculados}`}>
                  <span className="text-[10px] text-suave">{f.presentes}</span>
                  <div className="w-full rounded-t" style={{ height: `${Math.max(4, pct)}%`, background: pct >= 70 ? "var(--color-ok)" : pct >= 40 ? "var(--color-alerta)" : "var(--color-erro)" }} />
                  <span className="text-[9px] text-suave">{String(f.data).slice(8, 10)}/{String(f.data).slice(5, 7)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="rounded-2xl bg-painel p-4">
        <h2 className="mb-2 text-2xl font-bold">Horários</h2>
        <ul className="space-y-1">
          {[...(t.horarios || [])].sort((a: any, b: any) => a.dia_semana - b.dia_semana || a.hora_inicio.localeCompare(b.hora_inicio)).map((h: any) => (
            <li key={h.id} className="flex flex-wrap justify-between gap-x-3">
              <span>{DIAS[h.dia_semana]}{h.vale_de && String(h.vale_de) > hoje ? <span className="text-sm text-suave"> · começa {ddmm(String(h.vale_de))}</span> : null}</span>
              <span className="numero">{hora(h.hora_inicio)}–{hora(h.hora_fim)}{h.tipo_treino ? ` · ${h.tipo_treino}` : ""}
                {h.local && <> · {linkMaps(ctx.academia, h.local) ? <a className="underline" href={linkMaps(ctx.academia, h.local)!} target="_blank" rel="noopener noreferrer">📍 {h.local}</a> : `📍 ${h.local}`}</>}</span>
            </li>
          ))}
        </ul>
      </section>

      {ctx.equipe && proximas.length > 1 && (
        <section className="rounded-2xl bg-painel p-4">
          <h2 className="mb-2 text-xl font-bold">📆 Próximas aulas</h2>
          <ul className="space-y-1.5">
            {proximas.slice(0, 8).map((x) => {
              const c = ehCancelada(x);
              return (
                <li key={x.id + x.dia} className="flex flex-wrap items-center gap-2 rounded-xl bg-painel2 px-3 py-2 text-sm">
                  <span className={`numero flex-1 ${c ? "line-through opacity-60" : ""}`}><b>{DIAS[x.dia_semana].slice(0, 3)} {ddmm(x.dia)}</b> · {hora(x.hora_inicio)}–{hora(x.hora_fim)}</span>
                  {c ? <><span className="text-alerta">🚫 cancelada</span><button className="underline" onClick={() => desfazerCancelamento(c)}>desfazer</button></>
                    : <button className="text-suave underline" onClick={() => cancelarAula(x)}>cancelar</button>}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-suave">Cancelou? A turma e os responsáveis recebem o aviso no celular na hora.</p>
        </section>
      )}

      <section className="rounded-2xl bg-painel p-4">
        <h2 className="mb-3 text-2xl font-bold">Turma ({colegas.length})</h2>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {colegas.map((c) => (
            <div key={c.membro_id} className="flex flex-col items-center gap-1 text-center">
              <Avatar foto={c.foto_url} nome={c.nome} cor={c.cor_faixa} grau={c.grau} tamanho={56} />
              <span className="text-sm leading-tight">{c.apelido || primeiroNome(c.nome)}</span>
              {c.faixa && <span className="text-[11px] text-suave">{c.faixa}</span>}
            </div>
          ))}
          {!colegas.length && <p className="col-span-full text-sm text-suave">Só quem é da turma vê os colegas.</p>}
        </div>
      </section>
    </div>
  );
}
