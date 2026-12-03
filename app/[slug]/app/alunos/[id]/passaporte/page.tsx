"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { liberado } from "@/lib/planos";
import { dataBR } from "@/lib/util";
import { Avatar } from "@/components/Avatar";
import { Esqueleto } from "@/components/Esqueleto";

const MEDALHA: Record<string, string> = { ouro: "🥇 Ouro", prata: "🥈 Prata", bronze: "🥉 Bronze", participou: "Participou", nao_compareceu: "Não compareceu" };

// Passaporte do atleta: o histórico que acompanha o aluno (faixas, campeonatos,
// academias e presenças), para levar a um novo professor ou à federação.
export default function Passaporte({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const base = `/${ctx.academia.slug}/app`;
  const [p, setP] = useState<any>(null);
  const [gerando, setGerando] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: al } = await sb.from("painel_alunos").select("membro_id, perfil_id, nome, apelido, foto_url, nascimento, sexo, aluno_desde").eq("membro_id", id).maybeSingle();
      if (!al) return setP(false);
      // todas as academias da pessoa que eu posso ver (o próprio atleta vê todas)
      const { data: ms } = await sb.from("membros").select("id, entrou_em, saiu_em, ativo, academias(nome, cidade)").eq("perfil_id", al.perfil_id).eq("papel", "aluno");
      const ids = (ms || []).map((m: any) => m.id);
      const [{ data: gr }, { data: ins }, ...pres] = await Promise.all([
        sb.from("graduacoes").select("membro_id, faixa, grau, data, observacao, modalidades(nome)").in("membro_id", ids).order("data"),
        sb.from("inscricoes_evento").select("membro_id, classe, categoria_peso, resultado, eventos(titulo, inicio, local)").in("membro_id", ids),
        ...ids.map((m) => sb.from("presencas").select("id", { count: "exact", head: true }).eq("membro_id", m)),
      ]);
      const acad = Object.fromEntries((ms || []).map((m: any) => [m.id, m.academias?.nome || "—"]));
      setP({
        ...al,
        academias: (ms || []).map((m: any, i: number) => ({ nome: m.academias?.nome, cidade: m.academias?.cidade, desde: m.entrou_em, ate: m.saiu_em, ativo: m.ativo, presencas: (pres[i] as any)?.count || 0 })),
        faixas: (gr || []).map((g: any) => ({ ...g, academia: acad[g.membro_id] })),
        campeonatos: (ins || []).filter((x: any) => x.eventos).map((x: any) => ({ ...x, academia: acad[x.membro_id] })).sort((a: any, b: any) => String(b.eventos.inicio).localeCompare(a.eventos.inicio)),
      });
    })();
  }, [id]); // eslint-disable-line

  async function pdf() {
    if (!p) return;
    setGerando(true);
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      const cor = ctx.academia.cores?.primaria || "#1d4ed8";
      const L = 15, W = 180; let y = 15;
      const quebra = (h: number) => { if (y + h > 282) { doc.addPage(); y = 15; } };
      doc.setFillColor(cor); doc.rect(0, 0, 210, 30, "F");
      doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.text("Passaporte do atleta", L, 13);
      doc.setFontSize(12); doc.setFont("helvetica", "normal"); doc.text(p.nome + (p.nascimento ? ` · nascido(a) em ${dataBR(p.nascimento)}` : ""), L, 22);
      doc.setTextColor(20); y = 40;
      const titulo = (t: string) => { quebra(12); doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.text(t, L, y); y += 6; doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); };
      const linha = (t: string) => { const l = doc.splitTextToSize(t, W); quebra(l.length * 4.6); doc.text(l, L, y); y += l.length * 4.6 + 0.8; };
      titulo("Academias");
      p.academias.forEach((a: any) => linha(`${a.nome}${a.cidade ? ` (${a.cidade})` : ""} · desde ${a.desde ? dataBR(a.desde) : "—"}${a.ate ? ` até ${dataBR(a.ate)}` : a.ativo ? " · atual" : ""} · ${a.presencas} presenças`));
      y += 3; titulo("Faixas");
      if (!p.faixas.length) linha("Nenhuma graduação registrada.");
      p.faixas.forEach((g: any) => linha(`${dataBR(g.data)} · ${g.modalidades?.nome || ""}: ${g.faixa}${g.grau ? ` ${g.grau}º grau` : ""} · ${g.academia}${g.observacao ? ` · ${g.observacao}` : ""}`));
      y += 3; titulo("Campeonatos");
      if (!p.campeonatos.length) linha("Nenhum campeonato registrado.");
      p.campeonatos.forEach((c: any) => linha(`${dataBR(String(c.eventos.inicio).slice(0, 10))} · ${c.eventos.titulo}${c.classe ? ` · ${c.classe}` : ""}${c.categoria_peso ? ` ${c.categoria_peso}` : ""}${c.resultado ? ` · ${(MEDALHA[c.resultado] || c.resultado).replace(/^\S+ /, "")}` : ""}`));
      const n = doc.getNumberOfPages();
      for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(130); doc.text(`Emitido por ${ctx.academia.nome} em ${new Date().toLocaleDateString("pt-BR")} · MA Academias · página ${i} de ${n}`, 105, 292, { align: "center" }); }
      doc.save(`passaporte-${p.nome.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-")}.pdf`);
    } finally { setGerando(false); }
  }

  if (!liberado(ctx.academia, "passaporte")) return <p className="text-suave">O passaporte do atleta não está ligado para esta academia.</p>;
  if (p === false) return <p className="text-suave">Aluno não encontrado ou sem permissão para ver.</p>;
  if (!p) return <Esqueleto tipo="ficha" />;
  return (
    <div className="space-y-4">
      <Link href={`${base}/alunos/${id}`} className="text-sm text-suave">← Ficha</Link>
      <section className="flex items-center gap-4 rounded-2xl bg-painel p-4">
        <Avatar foto={p.foto_url} nome={p.nome} tamanho={64} />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-suave">🛂 Passaporte do atleta</p>
          <h1 className="text-3xl font-extrabold">{p.nome}</h1>
          <p className="text-sm text-suave">{p.nascimento ? `Nascido(a) em ${dataBR(p.nascimento)}` : ""}</p>
        </div>
        <button className="btn shrink-0" onClick={pdf} disabled={gerando}>{gerando ? "Gerando…" : "⬇️ PDF"}</button>
      </section>
      <p className="text-sm text-suave">O histórico do atleta em todas as academias do MA. Baixe o PDF para entregar a um novo professor ou à federação.</p>

      <section className="rounded-2xl bg-painel p-4">
        <h2 className="mb-2 text-2xl font-bold">🏠 Academias</h2>
        <ul className="space-y-1 text-sm">
          {p.academias.map((a: any, i: number) => <li key={i}><b>{a.nome}</b>{a.cidade ? ` · ${a.cidade}` : ""} · desde {a.desde ? dataBR(a.desde) : "—"}{a.ate ? ` até ${dataBR(a.ate)}` : a.ativo ? " · atual" : ""} · {a.presencas} presenças</li>)}
        </ul>
      </section>

      <section className="rounded-2xl bg-painel p-4">
        <h2 className="mb-2 text-2xl font-bold">🥋 Faixas</h2>
        {!p.faixas.length ? <p className="text-sm text-suave">Nenhuma graduação registrada.</p> : (
          <ol className="space-y-1 border-l-2 border-linha pl-3 text-sm">
            {p.faixas.map((g: any, i: number) => <li key={i}><b>{dataBR(g.data)}</b> · {g.modalidades?.nome}: {g.faixa}{g.grau ? ` ${g.grau}º grau` : ""} <span className="text-suave">· {g.academia}</span></li>)}
          </ol>
        )}
      </section>

      <section className="rounded-2xl bg-painel p-4">
        <h2 className="mb-2 text-2xl font-bold">🏅 Campeonatos</h2>
        {!p.campeonatos.length ? <p className="text-sm text-suave">Nenhum campeonato registrado.</p> : (
          <ul className="space-y-1 text-sm">
            {p.campeonatos.map((c: any, i: number) => <li key={i}><b>{dataBR(String(c.eventos.inicio).slice(0, 10))}</b> · {c.eventos.titulo}{c.classe ? ` · ${c.classe}` : ""}{c.categoria_peso ? ` ${c.categoria_peso}` : ""}{c.resultado ? ` · ${MEDALHA[c.resultado] || c.resultado}` : ""}</li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
