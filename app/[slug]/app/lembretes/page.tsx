"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { liberado } from "@/lib/planos";
import { toast } from "@/lib/toast";
import { Esqueleto } from "@/components/Esqueleto";

type Lembrete = { tipo: string; titulo: string; texto: string; exemplo: string; quando: string; dias?: { campo: string; rotulo: string; min: number; max: number }; precisa?: string };

// Cada lembrete automático tem um "tipo" (o mesmo das notificações).
// A academia desliga um tipo → o banco nem cria a notificação (academias.lembretes_off).
const ALUNOS: Lembrete[] = [
  { tipo: "convite_aula", titulo: "⏰ 1 h antes da aula: “Vai hoje?”", quando: "1 h antes de cada aula",
    texto: "Para quem ainda não confirmou. Na própria notificação: ✋ Vou e 🙋 Não vou hoje.", precisa: "pre_checkin",
    exemplo: "🥋 Judô Adulto às 19:00 — Tem treino daqui a 1 hora. Vai hoje?" },
  { tipo: "lembrete_aula", titulo: "🥋 30 min antes, para quem confirmou", quando: "30 min antes",
    texto: "Lembrete para quem tocou em ✋, com o botão “Não vou hoje”.", precisa: "pre_checkin",
    exemplo: "🥋 Judô Adulto começa às 19:00 — Você confirmou presença. Não esquece a garrafinha! 💧" },
  { tipo: "vencimento", titulo: "💳 Mensalidade vencendo, com o Pix a um toque", quando: "antes, no dia e depois do vencimento",
    texto: "O botão “Abrir o Pix” já abre o pagamento. Com 1 dia, o aviso sai na véspera (“vence amanhã”).", precisa: "mensalidades",
    dias: { campo: "aviso_vencimento_dias", rotulo: "Avisar quantos dias antes", min: 1, max: 10 },
    exemplo: "💳 Mensalidade vence amanhã — Mensalidade de 12/2026 — R$ 120,00, vencimento 10/12." },
  { tipo: "reengajar", titulo: "💛 “Sentimos sua falta”", quando: "depois de X dias sem treinar",
    texto: "O aluno (ou o responsável) recebe um convite para voltar, com a próxima aula da turma.",
    dias: { campo: "reengajar_dias", rotulo: "Depois de quantos dias sem vir", min: 5, max: 60 },
    exemplo: "🥋 Sentimos sua falta, Ana! — Faz 14 dias que você não treina. Tem aula amanhã, te esperamos!" },
  { tipo: "sequencia", titulo: "🔥 Sequência em risco", quando: "sexta às 10 h",
    texto: "Para quem vem batendo a meta de treinos e ainda pode manter a sequência na semana.", precisa: "sequencia",
    exemplo: "🔥 Sequência de 6 semanas em risco — Falta 1 treino esta semana para manter a sequência. Bora?" },
  { tipo: "conquista", titulo: "🏅 Conquistas e aniversário de academia", quando: "na hora",
    texto: "Títulos, sequências (4, 8, 12, 26 semanas), matéria da faixa completa, 6 meses e 1 ano de academia.",
    exemplo: "🔥 8 semanas seguidas! — Você bateu a meta de treinos 8 semanas seguidas. Não para agora!" },
  { tipo: "peso", titulo: "⚖️ Segunda é dia de pesar", quando: "segunda", precisa: "peso",
    texto: "Para quem está inscrito num campeonato nos próximos 60 dias.",
    exemplo: "⚖️ Segunda é dia de pesar — Registre seu peso no app para acompanhar a categoria." },
  { tipo: "aniversario", titulo: "🎂 Aniversários", quando: "no dia (e dias antes, para o professor)",
    texto: "Os colegas de turma ficam sabendo no dia; o professor, alguns dias antes.",
    exemplo: "🎂 Hoje é aniversário de Pedro! — Dá os parabéns no treino! Vai fazer 12 anos." },
  { tipo: "pendencia", titulo: "📌 Pendência antes do treino", quando: "até 2 h antes da aula",
    texto: "Recado do professor marcado como visível para o aluno.",
    exemplo: "📌 Lembrete para o treino de hoje — Trazer o atestado médico." },
];
const EQUIPE: Lembrete[] = [
  { tipo: "pre_aula", titulo: "📋 Quem confirmou, 30 min antes", quando: "30 min antes", precisa: "pre_checkin",
    texto: "O professor vê quantos vão e marca todos de uma vez com “Todos que confirmaram vieram”.",
    exemplo: "⏰ Judô Adulto às 19:00 — ✋ 9 confirmaram · 18 na turma. Toque para abrir a chamada." },
  { tipo: "falta", titulo: "👀 Aluno sumido", quando: "depois de X dias sem vir",
    texto: "Professor da turma e admins, com o atalho para chamar no WhatsApp.",
    dias: { campo: "alerta_dias_sem_vir", rotulo: "Depois de quantos dias sem vir", min: 5, max: 60 },
    exemplo: "👀 João sumiu — Não vem há 15 dias. Que tal mandar uma mensagem?" },
  { tipo: "graduacao", titulo: "🥋 Pronto para graduar", quando: "quando completa o tempo e as aulas",
    texto: "Uma vez por faixa, para o professor e os admins.",
    exemplo: "🥋 Pronto para graduar: Ana — 48 aulas e 7 meses na faixa azul (Judô). Próxima: amarela." },
  { tipo: "resumo", titulo: "📊 Resumo da semana", quando: "domingo às 18 h",
    texto: "Presenças, sumidos, aniversários da semana e quem está pronto para graduar.",
    exemplo: "📊 Resumo da semana — 86 presenças · 3 alunos sumidos · 2 aniversários na semana" },
  { tipo: "resumo_mes", titulo: "📈 Resumo do mês para o dono", quando: "dia 1 às 9 h",
    texto: "Alunos ativos, entradas e saídas, presenças, quanto entrou e o que está em aberto. Só para os admins.",
    exemplo: "📈 Seu mês de novembro — 👥 48 alunos ativos (+5 novos, −1 saíram) · ✅ 342 presenças · 💰 R$ 4.230 recebidos" },
];

export default function Lembretes() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const router = useRouter();
  const [a, setA] = useState<any>(null);
  const [dias, setDias] = useState<Record<string, string>>({});

  useEffect(() => {
    sb.from("academias").select("id, lembretes_off, aviso_vencimento_dias, reengajar_dias, alerta_dias_sem_vir, lembrete_peso_semanal, modulos, plano, recursos")
      .eq("id", ctx.academia.id).maybeSingle().then(({ data, error }) => {
        if (error) { toast(error.message.includes("lembretes_off") ? "Rode o supabase/ATUALIZAR-37.sql para usar as chavinhas dos lembretes." : error.message, { tipo: "erro" }); setA({ lembretes_off: [] }); return; }
        setA(data || { lembretes_off: [] });
      });
  }, []); // eslint-disable-line

  if (!ctx.admin) return <p className="text-suave">Só o admin da academia mexe nos lembretes automáticos.</p>;
  if (!a) return <Esqueleto tipo="lista" />;
  const off: string[] = a.lembretes_off || [];

  async function alternar(tipo: string) {
    const novo = off.includes(tipo) ? off.filter((x) => x !== tipo) : [...off, tipo];
    const antes = a;
    const extra: any = tipo === "peso" ? { lembrete_peso_semanal: novo.includes("peso") ? false : true } : {};
    setA({ ...a, lembretes_off: novo, ...extra });
    const { error } = await sb.from("academias").update({ lembretes_off: novo, ...extra }).eq("id", a.id);
    if (error) { setA(antes); return toast(error.message, { tipo: "erro" }); }
    toast(novo.includes(tipo) ? "Lembrete desligado" : "Lembrete ligado ✓", { tipo: "ok", ms: 1800 });
    router.refresh();
  }
  async function salvarDias(campo: string, min: number, max: number) {
    const n = Math.round(Number(dias[campo]));
    if (!Number.isFinite(n) || n < min || n > max) return toast(`Use um número de ${min} a ${max}.`, { tipo: "erro" });
    const { error } = await sb.from("academias").update({ [campo]: n }).eq("id", a.id);
    if (error) return toast(error.message, { tipo: "erro" });
    setA({ ...a, [campo]: n }); setDias({ ...dias, [campo]: "" }); toast("Salvo ✓", { tipo: "ok", ms: 1500 });
  }

  const disponivel = (l: Lembrete) => !l.precisa || (a.modulos?.[l.precisa] !== false && liberado(ctx.academia, l.precisa));
  const ligado = (l: Lembrete) => !off.includes(l.tipo) && (l.tipo !== "peso" || a.lembrete_peso_semanal !== false);

  // função comum (não componente): assim os campos não perdem o foco ao digitar
  const lista = (titulo: string, itens: Lembrete[]) => (
    <section className="space-y-2">
      <h2 className="text-xl font-bold">{titulo}</h2>
      <ul className="space-y-2">
        {itens.filter(disponivel).map((l) => {
          const on = ligado(l);
          return (
            <li key={l.tipo} className={`rounded-2xl bg-painel p-4 transition ${on ? "" : "opacity-60"}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{l.titulo}</p>
                  <p className="text-sm text-suave">{l.texto}</p>
                  <p className="mt-1 text-xs text-suave">🕑 {l.quando}</p>
                </div>
                <button type="button" role="switch" aria-checked={on} aria-label={`${on ? "Desligar" : "Ligar"}: ${l.titulo}`} onClick={() => alternar(l.tipo)}
                  className="relative mt-1 inline-block h-7 w-12 shrink-0 rounded-full transition" style={{ background: on ? "var(--color-ok)" : "var(--color-linha)" }}>
                  <span className="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all" style={{ left: on ? "1.4rem" : "0.15rem" }} />
                </button>
              </div>
              {on && l.dias && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <span>{l.dias.rotulo}:</span>
                  <input type="number" min={l.dias.min} max={l.dias.max} className="campo w-20 py-1.5" placeholder={String(a[l.dias.campo] ?? "")}
                    value={dias[l.dias.campo] ?? ""} onChange={(e) => setDias({ ...dias, [l.dias!.campo]: e.target.value })} aria-label={l.dias.rotulo} />
                  <span className="text-suave">agora: {a[l.dias.campo] ?? "—"}</span>
                  {dias[l.dias.campo] && <button className="btn-sec px-3 py-1 text-sm" onClick={() => salvarDias(l.dias!.campo, l.dias!.min, l.dias!.max)}>Salvar</button>}
                </div>
              )}
              {on && <p className="mt-2 rounded-xl bg-painel2 px-3 py-2 text-xs"><span className="text-suave">No celular: </span>{l.exemplo}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-4xl font-extrabold">⏰ Lembretes automáticos</h1>
        <p className="text-suave">Saem sozinhos no celular de cada um, na hora certa. Ligue só o que faz sentido para a sua academia.</p>
      </div>
      <p className="rounded-2xl bg-painel2 p-3 text-sm">💡 Cada pessoa também pode desligar os avisos dela em <Link className="underline" href={`/${ctx.academia.slug}/app/perfil`}>Minha conta → O que avisar no celular</Link>. Para receber, é preciso ativar as notificações no app.</p>
      {lista("Para os alunos e responsáveis", ALUNOS)}
      {lista("Para a equipe", EQUIPE)}
    </div>
  );
}
