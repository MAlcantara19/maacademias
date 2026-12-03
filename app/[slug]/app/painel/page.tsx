"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { DIAS, MESES, dinheiro } from "@/lib/util";
import { Esqueleto } from "@/components/Esqueleto";
import { Vazio } from "@/components/Vazio";
import { BarrasDeitadas, Colunas, Linha, MapaCalor } from "@/components/GraficosPainel";

// Painel do dono: a academia inteira numa tela, bem visual
export default function PainelDono() {
  const ctx = useCtx();
  const base = `/${ctx.academia.slug}/app`;
  const cor = ctx.academia.cores?.primaria || "#7c3aed";
  const [meses, setMeses] = useState(12);
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    setD(null);
    supabaseNavegador().rpc("painel_dono", { p_academia: ctx.academia.id, p_meses: meses }).then(({ data, error }) => {
      if (error) setErro(/function|painel_dono/.test(error.message) ? "O painel precisa do ATUALIZAR-36.sql no banco (Supabase → SQL Editor)." : error.message);
      else setD(data);
    });
  }, [ctx.academia.id, meses]);

  if (!ctx.admin) return <Vazio icone="🔒" titulo="Só para o admin" texto="O painel com os números da academia fica com quem administra." acao={{ rotulo: "Voltar ao início", href: base }} />;
  const topo = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-4xl font-extrabold">📈 Painel do dono</h1>
      <div className="flex gap-1 rounded-xl bg-painel p-1 text-sm">
        {[6, 12, 24].map((n) => <button key={n} className={`rounded-lg px-3 py-1.5 font-semibold ${meses === n ? "bg-painel2" : "text-suave"}`} onClick={() => setMeses(n)}>{n} meses</button>)}
      </div>
    </div>
  );
  if (erro) return <div className="space-y-4">{topo}<Vazio icone="🛠️" titulo="Quase lá" texto={erro} /></div>;
  if (!d) return <div className="space-y-4">{topo}<Esqueleto tipo="inicio" /></div>;

  const ms = d.meses || [];
  const rot = ms.map((m: any) => MESES[Number(m.mes.slice(5)) - 1].slice(0, 3) + (meses > 12 ? `/${m.mes.slice(2, 4)}` : ""));
  const atual = ms[ms.length - 1] || {}, anterior = ms[ms.length - 2] || {};
  const variacao = (a: number, b: number) => (!b ? null : Math.round(((a - b) / b) * 100));
  const vAtivos = variacao(atual.ativos, ms[0]?.ativos);
  const exp = d.experimentais || {};
  const conv = exp.vieram ? Math.round((exp.matricularam / exp.vieram) * 100) : null;
  const kpis = [
    { r: "alunos ativos", v: d.ativos, sub: vAtivos == null ? "" : `${vAtivos >= 0 ? "▲" : "▼"} ${Math.abs(vAtivos)}% em ${meses} meses`, ok: (vAtivos ?? 0) >= 0, href: `${base}/alunos` },
    { r: "recebido no mês", v: dinheiro(atual.receita || 0), sub: atual.previsto ? `de ${dinheiro(atual.previsto)} previsto` : "", ok: true, href: `${base}/mensalidades` },
    { r: "em atraso", v: dinheiro(d.inadimplencia?.valor || 0), sub: `${d.inadimplencia?.alunos || 0} aluno(s)`, ok: !(d.inadimplencia?.alunos > 0), href: `${base}/mensalidades` },
    { r: "experimentais que viraram aluno", v: conv == null ? "—" : `${conv}%`, sub: `${exp.matricularam || 0} de ${exp.vieram || 0} que vieram (6 meses)`, ok: true, href: `${base}/experimentais` },
  ];
  const turmas = (d.turmas || []).filter((t: any) => t.aulas > 0);
  const faixasPorMod: Record<string, any[]> = {};
  (d.faixas || []).forEach((f: any) => { (faixasPorMod[f.modalidade] ||= []).push(f); });
  const idades = d.idades || {};
  const sexo = d.sexo || {};
  const totalSexo = (sexo.M || 0) + (sexo.F || 0) + (sexo.outro || 0);

  return (
    <div className="space-y-5">
      {topo}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <Link key={k.r} href={k.href} className="rounded-2xl bg-painel p-4 transition hover:bg-painel2">
            <p className="numero text-3xl font-bold">{k.v ?? "—"}</p>
            <p className="text-sm text-suave">{k.r}</p>
            {k.sub && <p className={`mt-1 text-xs ${k.ok ? "text-suave" : "text-alerta"}`}>{k.sub}</p>}
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl bg-painel p-4">
          <h2 className="text-xl font-bold">Alunos ativos</h2>
          <p className="mb-2 text-xs text-suave">Quantos estavam treinando no fim de cada mês</p>
          <Linha nome="Alunos ativos" rotulos={rot} valores={ms.map((m: any) => m.ativos)} cor={cor} />
        </section>
        <section className="rounded-2xl bg-painel p-4">
          <h2 className="text-xl font-bold">Entraram × saíram</h2>
          <p className="mb-2 text-xs text-suave">Matrículas novas e saídas por mês</p>
          <Colunas rotulos={rot} series={[{ nome: "Entraram", cor }, { nome: "Saíram", cor: "#94a3b8" }]} valores={[ms.map((m: any) => m.entraram), ms.map((m: any) => m.sairam)]} />
        </section>
        <section className="rounded-2xl bg-painel p-4">
          <h2 className="text-xl font-bold">Mensalidades recebidas</h2>
          <p className="mb-2 text-xs text-suave">O que entrou de fato em cada mês (e o previsto)</p>
          <Colunas rotulos={rot} series={[{ nome: "Recebido", cor }, { nome: "Previsto", cor: "#94a3b8" }]} valores={[ms.map((m: any) => Number(m.receita)), ms.map((m: any) => Number(m.previsto))]}
            formato={(n) => n >= 1000 ? `R$${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k` : `R$${Math.round(n)}`} />
        </section>
        <section className="rounded-2xl bg-painel p-4">
          <h2 className="text-xl font-bold">Presenças</h2>
          <p className="mb-2 text-xs text-suave">Total de presenças marcadas por mês</p>
          <Colunas rotulos={rot} series={[{ nome: "Presenças", cor }]} valores={[ms.map((m: any) => m.presencas)]} />
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl bg-painel p-4">
          <h2 className="text-xl font-bold">Turmas mais cheias</h2>
          <p className="mb-3 text-xs text-suave">Média de alunos por aula nos últimos 30 dias</p>
          {turmas.length ? <BarrasDeitadas itens={turmas.map((t: any) => ({ rotulo: t.nome, valor: Number(t.media), cor: t.cor || cor, extra: `${t.alunos} matriculados${t.vagas ? ` / ${t.vagas} vagas` : ""}` }))} formato={(n) => `${n.toLocaleString("pt-BR")} por aula`} />
            : <p className="text-sm text-suave">Sem chamadas nos últimos 30 dias.</p>}
        </section>
        <section className="rounded-2xl bg-painel p-4">
          <h2 className="text-xl font-bold">Horários que lotam</h2>
          <p className="mb-3 text-xs text-suave">Últimos 90 dias</p>
          <MapaCalor celulas={d.horarios || []} dias={DIAS} cor={cor} />
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl bg-painel p-4">
          <h2 className="mb-3 text-xl font-bold">Alunos por faixa</h2>
          {Object.keys(faixasPorMod).length === 0 && <p className="text-sm text-suave">Nenhuma graduação registrada ainda.</p>}
          <div className="space-y-4">
            {Object.entries(faixasPorMod).map(([mod, l]) => {
              const tot = l.reduce((s, f) => s + Number(f.alunos), 0);
              return (
                <div key={mod}>
                  <p className="mb-1 text-sm font-semibold">{mod} <span className="font-normal text-suave">· {tot} alunos</span></p>
                  <div className="flex h-5 overflow-hidden rounded-md" style={{ gap: 2 }}>
                    {l.map((f) => <div key={f.faixa} title={`${f.faixa}: ${f.alunos}`} style={{ flexGrow: Number(f.alunos), background: f.cor || "#888", boxShadow: "inset 0 0 0 1px rgba(0,0,0,.25)" }} />)}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-suave">{l.map((f) => <span key={f.faixa} className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm border border-black/20" style={{ background: f.cor || "#888" }} />{f.faixa}: {f.alunos}</span>)}</div>
                </div>
              );
            })}
          </div>
        </section>
        <section className="rounded-2xl bg-painel p-4">
          <h2 className="mb-3 text-xl font-bold">Quem treina com a gente</h2>
          <Colunas altura={150} rotulos={["até 6", "7–11", "12–17", "18–29", "30–44", "45+"]} series={[{ nome: "Alunos", cor }]}
            valores={[[idades.ate6, idades.de7a11, idades.de12a17, idades.de18a29, idades.de30a44, idades.mais45].map((n) => n || 0)]} />
          {totalSexo > 0 && (
            <div className="mt-3">
              <div className="flex h-3 overflow-hidden rounded-full" style={{ gap: 2 }}>
                <div style={{ flexGrow: sexo.M || 0, background: cor }} /><div style={{ flexGrow: sexo.F || 0, background: "#94a3b8" }} />{sexo.outro ? <div style={{ flexGrow: sexo.outro, background: "var(--color-linha)" }} /> : null}
              </div>
              <p className="mt-1 text-xs text-suave">Masculino {Math.round(((sexo.M || 0) / totalSexo) * 100)}% · Feminino {Math.round(((sexo.F || 0) / totalSexo) * 100)}%{sexo.outro ? ` · Sem informação ${sexo.outro}` : ""}</p>
            </div>
          )}
          <p className="mt-3 text-xs text-suave">{d.ex_alunos || 0} ex-alunos no histórico · <Link className="underline" href={`${base}/cadastros`}>ver o cadastro geral</Link></p>
        </section>
      </div>
      <p className="text-xs text-suave">Comparando com o mês passado: {atual.entraram ?? 0} entraram (antes {anterior.entraram ?? 0}) e {atual.sairam ?? 0} saíram (antes {anterior.sairam ?? 0}).</p>
    </div>
  );
}
