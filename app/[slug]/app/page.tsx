"use client";
import { PedidosSenha } from "@/components/NovaSenha";
import { EscreverDepoimento } from "@/components/Depoimentos";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { DIAS, NENHUM, hora, hojeISO, addDias, dataBR, dataHoraBR, primeiroNome, whatsapp } from "@/lib/util";
import { Avatar } from "@/components/Avatar";
import { PreCheckin } from "@/components/PreCheckin";
import { DicaTelaInicial } from "@/components/InstalarApp";
import { AtivarPush } from "@/components/AtivarPush";
import { BotaoCiente, LeituraAviso, ResultadoEnquete } from "@/components/CienteAviso";
import { linkGoogleAgenda } from "@/components/BotaoAgenda";
import { ContagemCampeonato } from "@/components/ContagemCampeonato";
import { LerFichaQR } from "@/components/FichaRapida";
import { MetaPessoal } from "@/components/MetaPessoal";
import { CheckinGPS, CheckinsGPSHoje } from "@/components/CheckinGPS";
import { AniversarioDoDia } from "@/components/AniversarioDoDia";
import { liberado } from "@/lib/planos";
import { Barra } from "@/components/Grafico";
import { Tour } from "@/components/Tour";
import { MeuCadastroPendente } from "@/components/MeuCadastroPendente";
import { FaltandoSeguido } from "@/components/FaltandoSeguido";
import { QueroLutar } from "@/components/QueroLutar";
import { VagasComFila } from "@/components/VagasComFila";
import { AvisoNovidades } from "@/components/AvisoNovidades";
import { ComecoRapido } from "@/components/ComecoRapido";
import { ProximaFaixa, QuaseProntos } from "@/components/FilaGraduacao";
import { AvisosDaConta } from "@/components/AvisosDaConta";
import { SequenciaTreinos } from "@/components/SequenciaTreinos";
import { TurmasNovas } from "@/components/TurmasNovas";
import { Esqueleto } from "@/components/Esqueleto";

function Cartao({ titulo, children, href }: { titulo: string; children: React.ReactNode; href?: string }) {
  return (
    <section className="rounded-2xl bg-painel p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-2xl font-bold">{titulo}</h2>
        {href && <Link href={href} className="text-sm text-suave underline">Ver tudo</Link>}
      </div>
      {children}
    </section>
  );
}

function Numero({ valor, rotulo }: { valor: any; rotulo: string }) {
  return (
    <div className="rounded-2xl bg-painel p-4">
      <p className="numero text-4xl font-bold">{valor ?? "—"}</p>
      <p className="text-sm text-suave">{rotulo}</p>
    </div>
  );
}

export default function Inicio() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const base = `/${ctx.academia.slug}/app`;
  const [d, setD] = useState<any>(null);

  useEffect(() => {
    (async () => {
      const hoje = hojeISO();
      const dow = new Date(hoje + "T12:00:00").getDay();
      const acad = ctx.academia.id;
      const filtrarAvisos = (l: any[]) => (l || []).filter((a: any) => (!a.expira_em || new Date(a.expira_em) > new Date()) && (a.escopo !== "dia" || a.data === hoje));
      const comuns = () => Promise.all([
        sb.from("avisos").select("*").eq("academia_id", acad).order("fixado", { ascending: false }).order("criado_em", { ascending: false }).limit(5),
        sb.from("eventos").select("*").eq("academia_id", acad).gte("inicio", new Date().toISOString()).order("inicio").limit(4),
      ]).then(([a, e]) => ({ avisos: a.data || [], eventos: e.data || [] }));

      if (ctx.equipe) {
        const montar = (x: any) => {
          const anivUnicos = Array.from(new Map((x.aniversarios || []).map((a: any) => [a.membro_id, a])).values());
          setD({
            avisos: filtrarAvisos(x.avisos), eventos: x.eventos || [], resumo: x.resumo,
            aulasHoje: (x.aulasHoje || []).filter((h: any) => ctx.admin || h.turmas?.professor_id === ctx.professorId),
            respondidas: x.respondidas || 0, ausencias: x.ausencias || 0, experimentais: x.experimentais || 0,
            sumidos: (x.sumidos || []).filter((p: any) => !p.afastado), aniversarios: anivUnicos, campeonato: x.campeonato || null,
            graduar: x.graduar || [],
            comeco: { mod: x.mods > 0, turma: x.turmas > 0 },
            passos: [
              { ok: !!ctx.academia.logo_url, t: "Colocar a logo", href: `${base}/config` },
              { ok: !!ctx.academia.sobre && !ctx.academia.sobre.includes("Escreva aqui"), t: "Escrever o “Sobre nós”", href: `${base}/config` },
              { ok: !!ctx.academia.whatsapp && !!ctx.academia.endereco, t: "WhatsApp e endereço", href: `${base}/config` },
              { ok: x.mods > 0, t: "Cadastrar as modalidades e faixas", href: `${base}/gestao` },
              { ok: x.turmas > 0, t: "Criar as turmas", href: `${base}/gestao` },
              { ok: x.horarios > 0, t: "Colocar os horários", href: `${base}/gestao` },
              { ok: x.profs > 0, t: "Cadastrar os professores", href: `${base}/gestao` },
              { ok: (x.resumo?.alunos_ativos || 0) > 0, t: "Cadastrar alunos (ou mandar o link de cadastro)", href: `${base}/alunos` },
            ],
          });
        };
        // tudo numa consulta só (ATUALIZAR-36); se o banco ainda não tiver, faz as consultas de antes
        const { data: r, error } = await sb.rpc("inicio_equipe", { p_academia: acad, p_dias: ctx.academia.alerta_dias_sem_vir || 7 });
        if (!error && r) return montar({ ...r, aulasHoje: r.aulas_hoje });
        const [c, [mods, turmasCount, horariosCount, profsCount, resumo, aulasHoje, respondidas, ausencias, experimentais, painel, aniversarios, checklist, graduar]] = await Promise.all([comuns(), Promise.all([
          sb.from("modalidades").select("id", { count: "exact", head: true }).eq("academia_id", acad),
          sb.from("turmas").select("id", { count: "exact", head: true }).eq("academia_id", acad),
          sb.from("horarios").select("id, turmas!inner(academia_id)", { count: "exact", head: true }).eq("turmas.academia_id", acad),
          sb.from("membros").select("id", { count: "exact", head: true }).eq("academia_id", acad).eq("papel", "professor"),
          sb.from("resumo_academia").select("*").eq("academia_id", acad).maybeSingle(),
          sb.from("horarios").select("*, turmas!inner(id, nome, academia_id, professor_id, modalidades(nome, cor))").eq("turmas.academia_id", acad).eq("dia_semana", dow).order("hora_inicio"),
          sb.from("pendencias").select("id", { count: "exact", head: true }).eq("academia_id", acad).eq("status", "respondida"),
          sb.from("ausencias").select("id, membros!membro_id!inner(academia_id)", { count: "exact", head: true }).eq("membros.academia_id", acad).eq("status", "pendente"),
          sb.from("aulas_experimentais").select("id", { count: "exact", head: true }).eq("academia_id", acad).in("status", ["nova", "encaminhada"]),
          sb.from("painel_alunos").select("membro_id, nome, apelido, foto_url, cor_faixa, grau, faixa, faixa_modalidade, dias_sem_vir, whatsapp, afastado").eq("academia_id", acad).eq("ativo", true).gte("dias_sem_vir", ctx.academia.alerta_dias_sem_vir || 7).order("dias_sem_vir", { ascending: false }).limit(5),
          sb.from("proximos_aniversarios").select("*").eq("academia_id", acad).gte("proximo_aniversario", hoje).lte("proximo_aniversario", addDias(hoje, 7)).order("proximo_aniversario"),
          sb.from("checklist_campeonato").select("*").eq("academia_id", acad).gte("data_evento", new Date().toISOString()).order("data_evento").limit(1),
          sb.from("sugestoes_graduacao").select("*").eq("academia_id", acad).order("aulas_na_faixa", { ascending: false }),
        ])]);
        return montar({
          avisos: c.avisos, eventos: c.eventos, mods: mods.count || 0, turmas: turmasCount.count || 0, horarios: horariosCount.count || 0, profs: profsCount.count || 0,
          resumo: resumo.data, aulasHoje: aulasHoje.data, respondidas: respondidas.count, ausencias: ausencias.count, experimentais: experimentais.count,
          sumidos: painel.data, aniversarios: aniversarios.data, campeonato: checklist.data?.[0], graduar: graduar.data,
        });
      }

      // Aluno / responsável: tudo de uma leva só
      const ids = ctx.meusAlunos.map((a) => a.id);
      const emIds = ids.length ? ids : [NENHUM];
      const inicioMes = hoje.slice(0, 8) + "01";
      const dowSeg = (new Date(hoje + "T12:00:00").getDay() + 6) % 7; // segunda = 0
      const inicioSemana = addDias(hoje, -dowSeg);
      const [c, painel, horarios, pendencias, { count: indicados }, { data: pres }, { data: metas }, stc] = await Promise.all([
        comuns(),
        sb.from("painel_alunos").select("*").in("membro_id", emIds),
        sb.from("matriculas").select("membro_id, turmas(nome, modalidades(nome, cor), horarios(*))").in("membro_id", emIds).eq("status", "ativa"),
        sb.from("pendencias").select("*").in("membro_id", emIds).neq("status", "resolvida").eq("visivel_aluno", true),
        sb.from("indicacoes").select("id", { count: "exact", head: true }).in("indicador_id", emIds),
        sb.from("presencas").select("membro_id, aulas!inner(data)").in("membro_id", emIds).gte("aulas.data", inicioMes < inicioSemana ? inicioMes : inicioSemana),
        sb.from("membros").select("id, meta_semanal").in("id", emIds),
        Promise.all(ids.map((id) => sb.rpc("status_cadastro", { p_membro: id }).then((r: any) => [id, r.data] as [string, any]))),
      ]);
      // Próxima aula (hoje em diante)
      const lista: any[] = [];
      (horarios.data || []).forEach((m: any) => (m.turmas?.horarios || []).forEach((h: any) => {
        for (let k = 0; k < 7; k++) {
          const dia = addDias(hoje, k);
          if (new Date(dia + "T12:00:00").getDay() === h.dia_semana) lista.push({ ...h, dia, turma: m.turmas.nome, modalidade: m.turmas.modalidades, membro_id: m.membro_id });
        }
      }));
      const agora = new Date().toLocaleTimeString("sv-SE", { timeZone: "America/Sao_Paulo" });
      const proximas = lista
        .filter((a) => a.dia > hoje || a.hora_fim > agora)
        .sort((a, b) => (a.dia + a.hora_inicio).localeCompare(b.dia + b.hora_inicio));
      // responsável com mais de um filho: a próxima aula de cada um
      const porAluno = ids.map((id) => proximas.find((p) => p.membro_id === id)).filter(Boolean);
      // presenças do mês e da semana + meta semanal de cada um
      const resumo: Record<string, any> = {};
      for (const id of ids) {
        const ps = (pres || []).filter((p: any) => p.membro_id === id);
        resumo[id] = {
          mes: ps.filter((p: any) => p.aulas.data >= inicioMes).length,
          semana: ps.filter((p: any) => p.aulas.data >= inicioSemana).length,
          meta: (metas || []).find((m: any) => m.id === id)?.meta_semanal || ctx.academia.meta_semanal_padrao || 2,
          cadastro: stc.find((x) => x[0] === id)?.[1],
        };
      }
      setD({ avisos: filtrarAvisos(c.avisos), eventos: c.eventos, painel: painel.data || [], resumo, proxima: proximas[0], porAluno, pendencias: pendencias.data || [], indicados: indicados || 0 });
    })();
  }, [ctx.academia.id]); // eslint-disable-line

  const tour = (
    <Tour id="inicio" perfilId={ctx.perfil?.id} vistos={ctx.perfil?.tours_vistos} passos={ctx.equipe ? [
      { titulo: "Bem-vindo!", texto: "Aqui é o resumo da academia: aulas de hoje, alunos sumidos, aniversários e o que precisa da sua atenção." },
      { titulo: "Chamada em segundos", texto: "Em “Chamada”, escolha a turma e toque nos alunos. Os ícones ao lado do nome avisam pendências, aniversários e ausências." },
      { titulo: "Alunos e ranking", texto: "Em “Alunos” você filtra todo mundo e chama no WhatsApp com um toque. O ranking mostra quantidade, porcentagem e faixa etária." },
      { titulo: "Tudo no menu", texto: "Campeonatos, pendências, calendário e o QR Code da parede ficam em “Mais”." },
      { titulo: "Ficou com dúvida?", texto: "Em “❓ Como fazer” tem o passo a passo de tudo, com telas de exemplo: mensalidades e Pix, campeonatos, chamada, exame de faixa…" },
    ] : [
      { titulo: "Bem-vindo!", texto: "Aqui você vê sua próxima aula, sua frequência e os avisos da academia." },
      { titulo: "Seu perfil", texto: liberado(ctx.academia, "peso") ? "Acompanhe sua faixa, seu peso e seu histórico. Avise quando for faltar." : "Veja sua faixa, suas turmas e há quanto tempo você treina." },
      { titulo: "Carteirinha", texto: "Sua carteirinha digital fica no app, pronta para mostrar ou baixar." },
      { titulo: "Ficou com dúvida?", texto: "Em “❓ Como fazer” tem o passo a passo: pagar a mensalidade no Pix, avisar que vai na aula, instalar o app no celular…" },
    ]} guia={`/${ctx.academia.slug}/app/guia`} />
  );

  if (!d) return <Esqueleto tipo="inicio" />;
  // Retrospectiva do ano: aparece de novembro a janeiro
  const mesAgora = new Date().getMonth();
  const anoRetro = mesAgora === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear();
  const epocaRetro = mesAgora >= 10 || mesAgora === 0;

  return (
    <div className="space-y-5">
      {tour}
      <h1 className="text-4xl font-extrabold">Olá, {primeiroNome(ctx.perfil?.apelido || ctx.perfil?.nome)}!</h1>
      <AniversarioDoDia academia={ctx.academia} equipe={ctx.equipe} />
      {ctx.equipe && !ctx.vendoComo && <AvisoNovidades perfilId={ctx.perfil?.id} vistos={ctx.perfil?.tours_vistos} />}
      {!ctx.vendoComo && <DicaTelaInicial nome={ctx.academia.nome} />}
      {!ctx.vendoComo && <AtivarPush perfilId={ctx.perfil?.id} soConvite />}
      {!ctx.vendoComo && <AvisosDaConta perfil={ctx.perfil} base={base} />}
      <TurmasNovas academia={ctx.academia} base={base} />

      {ctx.equipe ? (
        <>
          <div className="flex flex-wrap gap-2">
            {ctx.admin && <Link href={`${base}/painel`} className="btn-sec text-sm">📈 Painel do dono</Link>}
            <Link href={`${base}/telao`} className="btn-sec text-sm">📺 Telão (modo TV)</Link>
            <LerFichaQR base={base} className="btn-sec text-sm" />
            <Link href={`${base}/exame-lote`} className="btn-sec text-sm">🎓 Exame em lote</Link>
            {ctx.admin && <Link href={`${base}/exportar`} className="btn-sec text-sm">📄 Relatório de impacto</Link>}
            {ctx.admin && <Link href={`${base}/exportar#backup`} className="btn-sec text-sm">📦 Backup</Link>}
          </div>
          {ctx.admin && !ctx.vendoComo && d.comeco && (!d.comeco.mod || !d.comeco.turma) && (
            <ComecoRapido academia={ctx.academia} membroId={ctx.membroId} temModalidade={d.comeco.mod} onPronto={() => location.reload()} />
          )}
          {ctx.admin && d.comeco?.mod && d.comeco?.turma && d.passos.some((p: any) => !p.ok) && (
            <section className="rounded-2xl border-2 border-dashed p-4" style={{ borderColor: "var(--cor)" }}>
              <h2 className="text-2xl font-bold">Primeiros passos da academia</h2>
              <p className="mb-2 text-sm text-suave">{d.passos.filter((p: any) => p.ok).length} de {d.passos.length} prontos</p>
              <ul className="space-y-1">
                {d.passos.map((p: any) => (
                  <li key={p.t}><Link href={p.href} className={`flex items-center gap-2 ${p.ok ? "text-suave line-through" : ""}`}><span>{p.ok ? "✅" : "⬜"}</span>{p.t}</Link></li>
                ))}
              </ul>
            </section>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Numero valor={d.resumo?.alunos_ativos} rotulo="alunos ativos" />
            <Numero valor={d.resumo?.novos_no_mes} rotulo="novos este mês" />
            <Numero valor={d.resumo?.menores} rotulo="menores de idade" />
            <Numero valor={d.resumo?.idade_media} rotulo="idade média" />
          </div>

          {(d.respondidas || d.ausencias || d.experimentais) > 0 && (
            <div className="flex flex-wrap gap-2">
              {d.respondidas > 0 && <Link href={`${base}/pendencias`} className="chip border-alerta">📨 {d.respondidas} pendência(s) para confirmar</Link>}
              {d.ausencias > 0 && <Link href={`${base}/pendencias`} className="chip border-alerta">🙋 {d.ausencias} ausência(s) para avaliar</Link>}
              {d.experimentais > 0 && <Link href={`${base}/experimentais`} className="chip border-alerta">🆕 {d.experimentais} aula(s) experimental(is)</Link>}
            </div>
          )}

          {(() => {
            // aula acontecendo agora (ou começando em até 60 min): atalho grande para a chamada.
            // Professor vê só as turmas dele. Sem aula perto, mostra a próxima de hoje.
            const agora = new Date().toLocaleTimeString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 5);
            const em60 = new Date(Date.now() + 60 * 60000).toLocaleTimeString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 5);
            const minhas = d.aulasHoje.filter((x: any) => ctx.admin || !ctx.professorId || x.turmas?.professor_id === ctx.professorId);
            const lista = minhas.length ? minhas : d.aulasHoje;
            const h = lista.find((x: any) => String(x.hora_inicio).slice(0, 5) <= em60 && String(x.hora_fim || "23:59").slice(0, 5) >= agora);
            if (!h) {
              const prox = lista.find((x: any) => String(x.hora_inicio).slice(0, 5) > agora);
              return prox ? (
                <Link href={`${base}/chamada?turma=${prox.turmas.id}&horario=${prox.id}`} className="flex items-center gap-3 rounded-2xl bg-painel p-3" style={{ borderLeft: `5px solid ${prox.turmas.modalidades?.cor || "var(--cor)"}` }}>
                  <span className="text-2xl" aria-hidden>🕒</span>
                  <span className="min-w-0 flex-1"><span className="block text-xs text-suave">Próxima aula hoje · {hora(prox.hora_inicio)}</span><b className="block truncate">{prox.turmas.nome}</b></span>
                  <span className="text-sm text-suave">Abrir chamada ›</span>
                </Link>
              ) : null;
            }
            const comecou = String(h.hora_inicio).slice(0, 5) <= agora;
            return (
              <Link href={`${base}/chamada?turma=${h.turmas.id}&horario=${h.id}`} className="flex items-center gap-4 rounded-2xl p-4 text-white shadow-lg" style={{ background: h.turmas.modalidades?.cor || "var(--cor)" }}>
                <span className="text-4xl" aria-hidden>{comecou ? "▶️" : "⏰"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm opacity-90">{comecou ? "Acontecendo agora" : `Começa às ${hora(h.hora_inicio)}`}</span>
                  <span className="block truncate text-2xl font-bold">{h.turmas.nome}</span>
                </span>
                <span className="rounded-xl bg-white/25 px-3 py-2 font-bold">✅ Chamada</span>
              </Link>
            );
          })()}

          <div className="grid gap-4 lg:grid-cols-2">
            <Cartao titulo={`Aulas de hoje · ${DIAS[new Date().getDay()]}`}>
              {d.aulasHoje.length === 0 && <p className="text-suave">Sem aulas hoje.</p>}
              <ul className="space-y-2">
                {d.aulasHoje.map((h: any) => (
                  <li key={h.id}>
                    <Link href={`${base}/chamada?turma=${h.turmas.id}&horario=${h.id}`} className="flex items-center gap-3 rounded-xl bg-painel2 p-3" style={{ borderLeft: `4px solid ${h.turmas.modalidades?.cor || "var(--cor)"}` }}>
                      <span className="numero text-xl font-bold">{hora(h.hora_inicio)}</span>
                      <span className="flex-1">{h.turmas.nome}{h.tipo_treino ? <span className="text-suave"> · {h.tipo_treino}</span> : null}</span>
                      <span className="text-sm text-suave">Fazer chamada</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Cartao>

            <Cartao titulo="Sumiram do treino" href={`${base}/alunos?ordem=dias_sem_vir`}>
              {d.sumidos.length === 0 && <p className="text-suave">Todo mundo treinando. 💪</p>}
              <ul className="space-y-3">
                {d.sumidos.map((p: any) => {
                  const z = whatsapp(p.whatsapp, `Oi, ${primeiroNome(p.apelido || p.nome)}! Sentimos sua falta no treino. Tá tudo bem?`);
                  return (
                    <li key={p.membro_id} className="flex items-center gap-3">
                      <Avatar foto={p.foto_url} nome={p.nome} cor={p.cor_faixa} grau={p.grau} faixa={p.faixa} modalidade={p.faixa_modalidade} tamanho={40} />
                      <Link href={`${base}/alunos/${p.membro_id}`} className="flex-1">
                        <p className="font-semibold">{p.apelido || p.nome}</p>
                        <p className="text-sm text-suave">{p.dias_sem_vir} dias sem vir</p>
                      </Link>
                      {z && <a href={z} target="_blank" className="btn-sec text-sm">Chamar</a>}
                    </li>
                  );
                })}
              </ul>
            </Cartao>

            <Cartao titulo="Aniversários da semana">
              {d.aniversarios.length === 0 && <p className="text-suave">Nenhum aniversário nos próximos 7 dias.</p>}
              <ul className="space-y-2">
                {d.aniversarios.map((a: any) => (
                  <li key={a.membro_id} className="flex justify-between">
                    <span>🎂 {a.apelido || a.nome} <span className="text-suave">({a.vai_fazer} anos)</span></span>
                    <span className="numero">{a.proximo_aniversario === hojeISO() ? "Hoje!" : dataBR(a.proximo_aniversario).slice(0, 5)}</span>
                  </li>
                ))}
              </ul>
            </Cartao>

            {d.graduar.length > 0 && (
              <Cartao titulo="Prontos para graduar 🥋">
                <ul className="space-y-2">
                  {d.graduar.map((g: any) => (
                    <li key={g.membro_id + g.modalidade_id} className="flex items-center gap-3">
                      <Avatar foto={g.foto_url} nome={g.nome} tamanho={36} mostrarFaixa={false} />
                      <div className="flex-1">
                        <p className="font-semibold">{g.apelido || g.nome}</p>
                        <p className="text-xs text-suave">{g.modalidade}: {g.faixa} → {g.proxima_faixa} · {g.aulas_na_faixa} aulas, {g.meses_na_faixa} meses</p>
                      </div>
                      <Link href={`${base}/tecnicas/exame?aluno=${g.membro_id}`} className="btn-sec text-sm">Exame</Link>
                    </li>
                  ))}
                </ul>
              </Cartao>
            )}

            {d.campeonato && (
              <Cartao titulo={d.campeonato.evento} href={`${base}/campeonatos/${d.campeonato.evento_id}`}>
                <p className="numero text-3xl font-bold">{d.campeonato.prontos} de {d.campeonato.atletas} atletas prontos</p>
                <div className="mt-2"><Barra pct={d.campeonato.pct_prontos} cor="var(--color-ok)" /></div>
                <p className="mt-2 text-sm text-suave">{dataHoraBR(d.campeonato.data_evento)}</p>
              </Cartao>
            )}
          </div>
          {liberado(ctx.academia, "fila_graduacao") && <QuaseProntos academiaId={ctx.academia.id} base={base} />}
          <VagasComFila />
          <CheckinsGPSHoje academiaId={ctx.academia.id} base={base} />
          <PedidosSenha />
          <FaltandoSeguido />
        </>
      ) : (
        <>
          <MeuCadastroPendente />
          {ctx.academia.modulos?.sequencia !== false && ctx.meusAlunos.slice(0, 3).map((al) => (
            <SequenciaTreinos key={`seq-${al.id}`} membroId={al.id} base={base} nome={ctx.meusAlunos.length > 1 || !al.eu ? primeiroNome(al.apelido || al.nome) : null} />
          ))}
          {epocaRetro && ctx.meusAlunos.length > 0 && (
            <section className="relative overflow-hidden rounded-2xl p-5 text-white" style={{ background: `linear-gradient(135deg, #121a36 0%, ${ctx.academia.cores?.primaria || "#7c3aed"} 130%)` }}>
              <span className="pointer-events-none absolute -right-4 -top-6 text-8xl opacity-20" aria-hidden>🎉</span>
              <p className="text-sm opacity-80">Retrospectiva</p>
              <h2 className="text-3xl font-extrabold leading-tight">Seu {anoRetro} no tatame</h2>
              <p className="mt-1 text-sm opacity-90">Treinos, graduações e medalhas do ano, em stories para postar.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {ctx.meusAlunos.map((al) => (
                  <Link key={al.id} href={`${base}/retrospectiva?membro=${al.id}&ano=${anoRetro}`} className="rounded-xl bg-white px-4 py-2 font-bold text-black">
                    {ctx.meusAlunos.length > 1 ? `Ver o de ${primeiroNome(al.apelido || al.nome)}` : "Ver agora ▶"}
                  </Link>
                ))}
              </div>
            </section>
          )}
          {ctx.academia.modulos?.campeonatos !== false && <QueroLutar />}
          {ctx.academia.modulos?.campeonatos !== false && <ContagemCampeonato alunos={ctx.meusAlunos} base={base} />}
          {!ctx.vendoComo && ctx.meusAlunos.slice(0, 3).map((al) => <MetaPessoal key={al.id} aluno={al} base={base} />)}
          {liberado(ctx.academia, "fila_graduacao") && <ProximaFaixa membroIds={ctx.meusAlunos.map((m) => m.id)} />}
          {!ctx.vendoComo && <EscreverDepoimento />}
          {(ctx.meusAlunos.length > 1 || (ctx.meusAlunos[0] && !ctx.meusAlunos[0].eu) ? d.porAluno || [] : d.proxima ? [d.proxima] : []).map((px: any) => {
            const al = ctx.meusAlunos.find((m) => m.id === px.membro_id);
            const deOutro = ctx.meusAlunos.length > 1 || !al?.eu;
            const nome = (al?.apelido || al?.nome || "").split(" ")[0];
            return (
            <section key={px.membro_id + px.id} className="rounded-2xl p-5 text-white" style={{ background: px.modalidade?.cor || "var(--cor)" }}>
              <p className="text-sm opacity-90">{deOutro ? <>🧒 <b>{al?.apelido || al?.nome}</b> · próxima aula</> : "Próxima aula"}</p>
              <p className="numero text-4xl font-bold">
                {px.dia === hojeISO() ? "Hoje" : DIAS[px.dia_semana]} · {hora(px.hora_inicio)}
              </p>
              <p>{px.turma}{px.tipo_treino ? ` · treino ${px.tipo_treino}` : ""}</p>
              {ctx.academia.modulos?.pre_checkin !== false && (
                <PreCheckin academiaId={ctx.academia.id} horarioId={px.id} data={px.dia} membroId={px.membro_id} claro nome={deOutro ? nome : null} />
              )}
              {px.dia === hojeISO() && !ctx.vendoComo && <CheckinGPS academia={ctx.academia} membroId={px.membro_id} nome={deOutro ? nome : null} claro />}
            </section>
            );
          })}
          {ctx.meusAlunos.some((m) => !m.eu) && <h2 className="text-2xl font-bold">👨‍👧 {ctx.meusAlunos.length > 1 ? "Meus filhos" : "Meu filho(a)"}</h2>}
          <div className="grid gap-3 sm:grid-cols-2">
            {d.painel.map((p: any) => {
              const r = d.resumo?.[p.membro_id] || {};
              const px = (d.porAluno || []).find((x: any) => x.membro_id === p.membro_id) || (d.proxima?.membro_id === p.membro_id ? d.proxima : null);
              const pend = d.pendencias.filter((x: any) => x.membro_id === p.membro_id).length;
              const bateu = r.semana >= r.meta;
              return (
                <div key={p.membro_id} className="space-y-3 rounded-2xl bg-painel p-4">
                  <Link href={`${base}/alunos/${p.membro_id}`} className="flex items-center gap-4">
                    <Avatar foto={p.foto_url} nome={p.nome} cor={p.cor_faixa} grau={p.grau} faixa={p.faixa} modalidade={p.faixa_modalidade} tamanho={56} />
                    <div className="flex-1">
                      <p className="font-semibold">{p.apelido || p.nome}</p>
                      <p className="text-sm text-suave">Faixa {p.faixa?.toLowerCase() || "—"} · frequência {p.frequencia_30d ?? "—"}%</p>
                      <div className="mt-2"><Barra pct={p.frequencia_30d} /></div>
                    </div>
                  </Link>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-xl bg-painel2 p-2"><p className="text-xs text-suave">📅 Este mês</p><p className="numero text-xl font-bold">{r.mes ?? 0} treino(s)</p></div>
                    <button type="button" className="rounded-xl bg-painel2 p-2 text-left" title="Toque para mudar a meta" onClick={async () => {
                      const v = prompt("Meta de treinos por semana (1 a 14):", String(r.meta || 2));
                      if (!v) return;
                      const { error } = await sb.rpc("definir_meta", { p_membro: p.membro_id, p_meta: Number(v) });
                      if (error) return alert(error.message);
                      setD((x: any) => ({ ...x, resumo: { ...x.resumo, [p.membro_id]: { ...r, meta: Number(v) } } }));
                    }}>
                      <p className="text-xs text-suave">🎯 Meta da semana ✏️</p>
                      <p className="numero text-xl font-bold">{r.semana ?? 0}/{r.meta || 2} {bateu ? "🔥" : ""}</p>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-painel"><div className="h-full" style={{ width: `${Math.min(100, ((r.semana || 0) / (r.meta || 2)) * 100)}%`, background: bateu ? "var(--color-ok)" : "var(--cor)" }} /></div>
                    </button>
                  </div>
                  <div className="space-y-1 text-sm">
                    {px && <p>🕒 Próxima: <b>{px.dia === hojeISO() ? "hoje" : DIAS[px.dia_semana]} {hora(px.hora_inicio)}</b> · {px.turma}</p>}
                    {pend > 0 && <p>📌 {pend} pendência(s) com a academia</p>}
                    {r.cadastro && !r.cadastro.completo && <Link className="block text-alerta underline" href={`${base}/alunos/${p.membro_id}/cadastro`}>📋 Cadastro: falta {r.cadastro.pendencias.length} item(ns)</Link>}
                    {p.mensalidades_em_aberto > 0 && liberado(ctx.academia, "mensalidades") && <Link className="block underline" href={`${base}/mensalidades`}>💳 {p.mensalidades_em_aberto} mensalidade(s) em aberto</Link>}
                  </div>
                </div>
              );
            })}
          </div>
          {ctx.meusAlunos[0] && liberado(ctx.academia, "indicacoes") && (() => {
            const link = typeof window !== "undefined" ? `${window.location.origin}/${ctx.academia.slug}/cadastro?indicado=${ctx.meusAlunos[0].id}` : "";
            const texto = `Bora treinar comigo na ${ctx.academia.nome}? 🥋 Faz o cadastro por aqui: ${link}`;
            return (
              <Cartao titulo="🤝 Indique um amigo">
                <p className="text-sm text-suave">
                  Mande seu link para um amigo. Quando ele se cadastrar{ctx.academia.recompensa_indicacao ? <>, você ganha: <b className="text-texto">{ctx.academia.recompensa_indicacao}</b></> : ", você ganha o título 🤝 Embaixador"}.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a className="btn text-sm" target="_blank" href={`https://wa.me/?text=${encodeURIComponent(texto)}`}>Mandar no WhatsApp</a>
                  <button className="btn-sec text-sm" onClick={() => navigator.clipboard.writeText(link)}>Copiar link</button>
                </div>
                {d.indicados > 0 && <p className="mt-2 text-sm">Você já trouxe <b>{d.indicados}</b> amigo(s). Valeu! 🙌</p>}
              </Cartao>
            );
          })()}
          {d.pendencias.length > 0 && (
            <Cartao titulo="Pendências" href={`${base}/pendencias`}>
              <ul className="space-y-2">
                {d.pendencias.map((p: any) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <span>{p.status === "respondida" ? "📨" : "📌"} {p.titulo}</span>
                    {p.prazo && <span className="text-sm text-suave">até {dataBR(p.prazo).slice(0, 5)}</span>}
                  </li>
                ))}
              </ul>
            </Cartao>
          )}
        </>
      )}

      {d.avisos.length > 0 && (
        <Cartao titulo="Avisos">
          <ul className="space-y-3">
            {d.avisos.map((a: any) => (
              <li key={a.id} className="border-l-4 pl-3" style={{ borderColor: "var(--cor)" }}>
                <p className="font-semibold">{a.fixado ? "📌 " : ""}{a.titulo}</p>
                {a.texto && <p className="text-sm text-suave">{a.texto}</p>}
                {a.opcoes?.length > 0
                  ? <ResultadoEnquete avisoId={a.id} opcoes={a.opcoes} perfilId={ctx.vendoComo ? null : ctx.perfil?.id} equipe={ctx.equipe} />
                  : ctx.equipe ? <LeituraAviso avisoId={a.id} titulo={a.titulo} /> : !ctx.vendoComo && <BotaoCiente avisoId={a.id} perfilId={ctx.perfil?.id} />}
              </li>
            ))}
          </ul>
        </Cartao>
      )}

      {d.eventos.length > 0 && (
        <Cartao titulo="Próximos eventos" href={`${base}/calendario`}>
          <ul className="space-y-2">
            {d.eventos.map((e: any) => (
              <li key={e.id} className="flex justify-between gap-3">
                <span>{e.tipo === "campeonato" ? "🥇" : e.tipo === "feriado" ? "🏖️" : "📅"} {e.titulo}</span>
                <span className="shrink-0 text-sm text-suave">{dataHoraBR(e.inicio)} <a href={linkGoogleAgenda(e, ctx.academia.nome)} target="_blank" rel="noreferrer" aria-label="Adicionar ao Google Agenda" title="Adicionar ao Google Agenda">📆</a></span>
              </li>
            ))}
          </ul>
        </Cartao>
      )}
    </div>
  );
}
