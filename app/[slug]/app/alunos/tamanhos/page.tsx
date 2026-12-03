"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { liberado } from "@/lib/planos";
import { dataBR } from "@/lib/util";
import { alertaUniforme } from "@/lib/uniformes";
import { Esqueleto } from "@/components/Esqueleto";

type Linha = {
  membro_id: string; nome: string; nascimento: string | null; idade: number | null; turmas: string[] | null; faixa: string | null; grau: number | null;
  judogi?: string | null; judogi_em?: string | null; judogi_avaliacao?: string | null;
  faixa_tamanho?: string | null; faixa_em?: string | null; faixa_avaliacao?: string | null;
  peso_kg?: number | null; altura_cm?: number | null; categoria?: string | null;
};
type Coluna = { id: string; nome: string; peso?: boolean; valor: (l: Linha) => string; alerta?: (l: Linha) => boolean };

const COLUNAS: Coluna[] = [
  { id: "judogi", nome: "Judogi", valor: (l) => l.judogi || "—", alerta: (l) => alertaUniforme(l.judogi, l.judogi_em, l.judogi_avaliacao).alerta },
  { id: "faixa_tamanho", nome: "Tam. faixa", valor: (l) => l.faixa_tamanho || "—", alerta: (l) => alertaUniforme(l.faixa_tamanho, l.faixa_em, l.faixa_avaliacao).alerta },
  { id: "graduacao", nome: "Graduação", valor: (l) => (l.faixa ? `${l.faixa}${l.grau ? ` ${l.grau}º` : ""}` : "—") },
  { id: "nascimento", nome: "Nascimento", valor: (l) => (l.nascimento ? dataBR(l.nascimento) : "—") },
  { id: "idade", nome: "Idade", valor: (l) => (l.idade != null ? String(l.idade) : "—") },
  { id: "altura", nome: "Altura", peso: true, valor: (l) => (l.altura_cm ? `${Number(l.altura_cm)} cm` : "—") },
  { id: "peso", nome: "Peso", peso: true, valor: (l) => (l.peso_kg ? `${Number(l.peso_kg).toLocaleString("pt-BR")} kg` : "—") },
  { id: "categoria", nome: "Categoria", peso: true, valor: (l) => l.categoria || "—" },
];
const PADRAO = ["judogi", "faixa_tamanho", "nascimento", "idade"];
const CHAVE = "ma_tamanhos_colunas";

// Tabela de tamanhos: judogi e faixa de todos os alunos (ou de uma turma),
// com o ⚠️ de quem precisa conferir, resumo para o pedido e download em PDF/imagem.
export default function Tamanhos() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const base = `/${ctx.academia.slug}/app`;
  const comPeso = liberado(ctx.academia, "peso");
  const colunasLiberadas = COLUNAS.filter((c) => !c.peso || comPeso);
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState("");
  const [turma, setTurma] = useState("");
  const [busca, setBusca] = useState("");
  const [soAlerta, setSoAlerta] = useState(false);
  const [ordem, setOrdem] = useState<"nome" | "judogi" | "idade">("nome");
  const [cols, setCols] = useState<string[]>(PADRAO);
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(CHAVE) || "null"); if (Array.isArray(v)) setCols(v); } catch {}
  }, []);
  const [baixando, setBaixando] = useState("");
  const tabela = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (async () => {
      const [{ data: al }, tam, cat] = await Promise.all([
        sb.from("painel_alunos").select("membro_id, nome, nascimento, idade, turmas, faixa, grau").eq("academia_id", ctx.academia.id).eq("ativo", true),
        sb.from("tamanhos_alunos").select("*").eq("academia_id", ctx.academia.id),
        comPeso ? sb.from("atletas_categoria").select("membro_id, classe, categoria_peso").eq("academia_id", ctx.academia.id) : Promise.resolve({ data: [] as any[] }),
      ]);
      if (tam.error) setErro("Rode o supabase/ATUALIZAR-29.sql para ver os tamanhos de judogi e faixa.");
      const t = new Map<string, any>((tam.data || []).map((x: any) => [x.membro_id, x]));
      const c = new Map<string, string>();
      for (const x of (cat.data || []) as any[]) if (x.categoria_peso && !c.has(x.membro_id)) c.set(x.membro_id, `${x.classe} ${x.categoria_peso.replace(/^.* ([-+]\d+ kg)$/, "$1")}`);
      setLinhas((al || []).map((a: any) => ({ ...a, ...(t.get(a.membro_id) || {}), membro_id: a.membro_id, faixa: a.faixa, categoria: c.get(a.membro_id) || null })));
    })();
  }, []); // eslint-disable-line

  function alternar(id: string) {
    const novo = cols.includes(id) ? cols.filter((c) => c !== id) : COLUNAS.map((c) => c.id).filter((c) => c === id || cols.includes(c));
    setCols(novo);
    try { localStorage.setItem(CHAVE, JSON.stringify(novo)); } catch {}
  }

  const turmas = useMemo(() => Array.from(new Set((linhas || []).flatMap((l) => l.turmas || []))).sort(), [linhas]);
  const visiveis = colunasLiberadas.filter((c) => cols.includes(c.id));
  const temAlerta = (l: Linha) => !!(COLUNAS[0].alerta!(l) || COLUNAS[1].alerta!(l));
  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const l = (linhas || []).filter((x) => (!turma || (x.turmas || []).includes(turma)) && (!t || x.nome.toLowerCase().includes(t)) && (!soAlerta || temAlerta(x)));
    return l.sort((a, b) => ordem === "judogi" ? (a.judogi || "zz").localeCompare(b.judogi || "zz", "pt-BR", { numeric: true }) || a.nome.localeCompare(b.nome)
      : ordem === "idade" ? (a.idade ?? 999) - (b.idade ?? 999) || a.nome.localeCompare(b.nome) : a.nome.localeCompare(b.nome, "pt-BR"));
  }, [linhas, turma, busca, soAlerta, ordem]); // eslint-disable-line

  // resumo para o pedido: quantos de cada tamanho
  const resumo = (k: "judogi" | "faixa_tamanho") => {
    const m = new Map<string, number>();
    for (const l of lista) { const v = l[k]; if (v) m.set(v, (m.get(v) || 0) + 1); }
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0], "pt-BR", { numeric: true }));
  };
  const alertas = lista.filter(temAlerta).length;
  const titulo = `Tamanhos · ${turma || "todos os alunos"}`;

  async function baixarPdf() {
    setBaixando("pdf");
    try {
      const { jsPDF } = await import("jspdf");
      const deitado = visiveis.length > 5;
      const doc = new jsPDF({ unit: "mm", format: "a4", orientation: deitado ? "landscape" : "portrait" });
      const L = 12, W = deitado ? 273 : 186, FIM = deitado ? 195 : 282;
      const cor = ctx.academia.cores?.primaria || "#1d4ed8";
      let y = 14;
      doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.text(ctx.academia.nome || "Academia", L, y);
      doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(110);
      doc.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, L + W, y, { align: "right" }); doc.setTextColor(20);
      y += 6; doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text(`${titulo} · ${lista.length} alunos`, L, y); y += 6;
      const wNome = Math.max(50, W - 8 - visiveis.length * 24);
      const ws = [8, wNome, ...visiveis.map(() => (W - 8 - wNome) / Math.max(1, visiveis.length))];
      const cab = () => {
        doc.setFillColor(cor); doc.rect(L, y, W, 7, "F"); doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(9);
        let cx = L + 1.5; ["#", "Nome", ...visiveis.map((c) => c.nome)].forEach((t, i) => { doc.text(t, cx, y + 4.8); cx += ws[i]; });
        doc.setTextColor(20); y += 7;
      };
      cab(); doc.setFontSize(9);
      lista.forEach((l, i) => {
        if (y + 6.5 > FIM) { doc.addPage(); y = 14; cab(); doc.setFontSize(9); }
        if (i % 2) { doc.setFillColor(244, 245, 248); doc.rect(L, y, W, 6.5, "F"); }
        let cx = L + 1.5;
        doc.setFont("helvetica", "normal"); doc.text(String(i + 1), cx, y + 4.5); cx += ws[0];
        doc.text(doc.splitTextToSize(l.nome, ws[1] - 2)[0], cx, y + 4.5); cx += ws[1];
        visiveis.forEach((c, k) => {
          const al = c.alerta?.(l);
          if (al) { doc.setFont("helvetica", "bold"); doc.setTextColor(200, 110, 0); }
          doc.text(`${c.valor(l)}${al ? " (!)" : ""}`, cx, y + 4.5);
          doc.setFont("helvetica", "normal"); doc.setTextColor(20);
          cx += ws[k + 2];
        });
        doc.setDrawColor(225); doc.line(L, y + 6.5, L + W, y + 6.5); y += 6.5;
      });
      y += 5;
      if (y + 16 > FIM) { doc.addPage(); y = 14; }
      doc.setFontSize(9);
      const rj = resumo("judogi"), rf = resumo("faixa_tamanho");
      if (cols.includes("judogi") && rj.length) { doc.text(`Judogi: ${rj.map(([t, n]) => `${t} x${n}`).join(" · ")}`, L, y); y += 5; }
      if (cols.includes("faixa_tamanho") && rf.length) { doc.text(`Faixa: ${rf.map(([t, n]) => `${t} x${n}`).join(" · ")}`, L, y); y += 5; }
      doc.setTextColor(110); doc.text("(!) = conferir: mais de 3 meses sem conferir, ou da última vez não ficou bom.", L, y);
      doc.save(`tamanhos-${(turma || "todos").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`);
    } finally { setBaixando(""); }
  }
  async function baixarImagem() {
    if (!tabela.current) return;
    setBaixando("img");
    try {
      const url = await (await import("html-to-image")).toPng(tabela.current, { pixelRatio: 2, cacheBust: true, backgroundColor: "#ffffff" });
      const a = document.createElement("a"); a.href = url; a.download = `tamanhos-${(turma || "todos").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`; a.click();
    } finally { setBaixando(""); }
  }

  if (!ctx.equipe) return <p className="text-suave">Só a equipe da academia vê esta tabela.</p>;
  if (!liberado(ctx.academia, "uniformes")) return <p className="text-suave">A tabela de tamanhos está desligada para esta academia.</p>;
  return (
    <div className="space-y-4">
      <div>
        <Link href={`${base}/alunos`} className="text-sm text-suave">← Alunos</Link>
        <h1 className="text-4xl font-extrabold">📏 Tamanhos e pedidos</h1>
        <p className="text-suave">Judogi e faixa de cada aluno. ⚠️ = conferir (mais de 3 meses sem olhar, ou da última vez não ficou bom).</p>
      </div>
      {erro && <p className="rounded-xl bg-painel p-3 text-alerta">{erro}</p>}

      <div className="flex flex-col gap-2 sm:flex-row">
        <select className="campo sm:max-w-xs" value={turma} onChange={(e) => setTurma(e.target.value)}>
          <option value="">Todas as turmas</option>
          {turmas.map((t) => <option key={t}>{t}</option>)}
        </select>
        <input className="campo" placeholder="Buscar aluno" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select className="campo sm:max-w-[12rem]" value={ordem} onChange={(e) => setOrdem(e.target.value as any)}>
          <option value="nome">Ordem: nome</option><option value="judogi">Ordem: judogi</option><option value="idade">Ordem: idade</option>
        </select>
      </div>

      <div className="rounded-2xl bg-painel p-3">
        <p className="mb-2 text-sm font-semibold">Colunas (o nome sempre aparece)</p>
        <div className="flex flex-wrap gap-1">
          {colunasLiberadas.map((c) => (
            <button key={c.id} type="button" role="switch" aria-checked={cols.includes(c.id)} className="chip text-xs" onClick={() => alternar(c.id)}
              style={cols.includes(c.id) ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>
              {cols.includes(c.id) ? "✓ " : ""}{c.nome}
            </button>
          ))}
          <button type="button" className="chip text-xs" onClick={() => setSoAlerta(!soAlerta)} style={soAlerta ? { background: "var(--color-alerta, #f59e0b)", color: "#111" } : {}}>
            ⚠️ Só quem precisa conferir {alertas ? `(${alertas})` : ""}
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn" onClick={baixarPdf} disabled={!lista.length || !!baixando}>{baixando === "pdf" ? "Gerando…" : "⬇️ Baixar PDF"}</button>
          <button className="btn-sec" onClick={baixarImagem} disabled={!lista.length || !!baixando}>{baixando === "img" ? "Gerando…" : "🖼️ Baixar imagem"}</button>
        </div>
      </div>

      {!linhas ? <Esqueleto tipo="lista" /> : !lista.length ? <p className="text-suave">Nenhum aluno aqui.</p> : (
        <div className="overflow-x-auto rounded-2xl">
          <div ref={tabela} className="min-w-max bg-white p-3 text-slate-900">
            <p className="mb-2 text-sm font-bold">{ctx.academia.nome} · {titulo} · {lista.length} alunos</p>
            <table className="text-sm">
              <thead>
                <tr className="text-left text-white" style={{ background: ctx.academia.cores?.primaria || "#1d4ed8" }}>
                  <th className="px-2 py-1">#</th><th className="px-2 py-1">Nome</th>
                  {visiveis.map((c) => <th key={c.id} className="whitespace-nowrap px-2 py-1">{c.nome}</th>)}
                </tr>
              </thead>
              <tbody>
                {lista.map((l, i) => (
                  <tr key={l.membro_id} className={i % 2 ? "bg-slate-100" : ""}>
                    <td className="px-2 py-1 text-slate-500">{i + 1}</td>
                    <td className="px-2 py-1"><Link href={`${base}/alunos/${l.membro_id}`} className="hover:underline">{l.nome}</Link></td>
                    {visiveis.map((c) => {
                      const al = c.alerta?.(l);
                      return <td key={c.id} className={`whitespace-nowrap px-2 py-1 ${al ? "font-bold text-amber-700" : ""}`}>{c.valor(l)}{al ? " ⚠️" : ""}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {(cols.includes("judogi") || cols.includes("faixa_tamanho")) && (
              <div className="mt-3 space-y-1 text-xs">
                {cols.includes("judogi") && resumo("judogi").length > 0 && <p><b>Judogi:</b> {resumo("judogi").map(([t, n]) => `${t} ×${n}`).join(" · ")}</p>}
                {cols.includes("faixa_tamanho") && resumo("faixa_tamanho").length > 0 && <p><b>Faixa:</b> {resumo("faixa_tamanho").map(([t, n]) => `${t} ×${n}`).join(" · ")}</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
