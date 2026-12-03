"use client";
import { use, useEffect, useRef, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { MESES, dataBR, dinheiro } from "@/lib/util";
import { Esqueleto } from "@/components/Esqueleto";

const FORMAS: Record<string, string> = { pix: "Pix", cartao: "cartão", dinheiro: "dinheiro", outro: "outro meio" };

// Valor por extenso (até milhões), para o recibo ficar "de verdade"
function porExtenso(valor: number): string {
  const u = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
  const d = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
  const c = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
  const ate999 = (n: number): string => {
    if (n === 100) return "cem";
    const partes: string[] = [];
    if (n >= 100) partes.push(c[Math.floor(n / 100)]);
    const r = n % 100;
    if (r >= 20) partes.push(d[Math.floor(r / 10)] + (r % 10 ? " e " + u[r % 10] : ""));
    else if (r) partes.push(u[r]);
    return partes.join(" e ");
  };
  const inteiro = Math.floor(valor), cent = Math.round((valor - inteiro) * 100);
  const mil = Math.floor(inteiro / 1000), resto = inteiro % 1000;
  let reais = [mil ? (mil === 1 ? "mil" : ate999(mil) + " mil") : "", resto ? ate999(resto) : ""].filter(Boolean).join(resto && (resto < 100 || resto % 100 === 0) ? " e " : " ");
  if (!inteiro) reais = "";
  const txt = [reais ? `${reais} ${inteiro === 1 ? "real" : "reais"}` : "", cent ? `${ate999(cent)} ${cent === 1 ? "centavo" : "centavos"}` : ""].filter(Boolean).join(" e ");
  return txt || "zero reais";
}

// Recibo para imprimir, salvar em PDF, baixar como imagem ou mandar no WhatsApp
export default function Recibo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const [c, setC] = useState<any>(null);
  const [nome, setNome] = useState("");
  const [gerando, setGerando] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    sb.from("cobrancas_atualizadas").select("*").eq("id", id).maybeSingle().then(async ({ data }) => {
      setC(data || false);
      if (data) {
        const { data: m } = await sb.from("membros").select("perfis(nome)").eq("id", data.membro_id).maybeSingle();
        setNome((m as any)?.perfis?.nome || "");
      }
    });
  }, [id]); // eslint-disable-line

  if (c === false) return <p className="text-suave">Recibo não encontrado.</p>;
  if (!c) return <Esqueleto tipo="ficha" />;
  if (c.status !== "paga") return <p className="text-suave">Esta mensalidade ainda não foi paga.</p>;

  const a = ctx.academia;
  const mes = `${MESES[Number(c.competencia.slice(5, 7)) - 1]}/${c.competencia.slice(0, 4)}`;
  const valor = Number(c.valor_pago || c.valor);
  const numero = String(c.recibo_numero).padStart(5, "0");
  const recebedor = c.recebedor_id ? c.recebedor_nome : null;

  async function baixarImagem() {
    if (!ref.current) return;
    setGerando(true);
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(ref.current, { pixelRatio: 2, backgroundColor: "#ffffff", cacheBust: true });
      const l = document.createElement("a");
      l.href = url; l.download = `recibo-${numero}-${a.slug}.png`; l.click();
    } catch { alert("Não deu para gerar a imagem neste aparelho. Use “Imprimir / salvar PDF”."); }
    setGerando(false);
  }
  const textoZap = `✅ Recibo nº ${numero} — ${a.nome}\n\nRecebemos de ${nome} o valor de ${dinheiro(valor)} referente à mensalidade de ${mes}${c.descricao ? ` (${c.descricao})` : ""}, pago em ${dataBR(c.pago_em)}.${recebedor ? ` Recebido por ${recebedor}.` : ""}\n\n${typeof location !== "undefined" ? location.href : ""}`;

  return (
    <div className="space-y-4">
      <div className="nao-imprimir flex flex-wrap gap-2">
        <button className="btn" onClick={() => window.print()}>Imprimir / salvar PDF</button>
        <button className="btn-sec" onClick={baixarImagem} disabled={gerando}>{gerando ? "Gerando…" : "🖼️ Baixar imagem"}</button>
        <a className="btn-sec" target="_blank" href={`https://wa.me/?text=${encodeURIComponent(textoZap)}`}>WhatsApp</a>
        <button className="btn-sec" onClick={() => history.back()}>Voltar</button>
      </div>
      <article ref={ref} className="imprimir-claro relative mx-auto max-w-xl overflow-hidden rounded-2xl border border-linha bg-white p-8 text-black" style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" } as any}>
        {/* logo da academia de fundo, bem clarinha (mesmo estilo da carteirinha) */}
        {a.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={a.logo_url} alt="" aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[75%] w-[75%] -translate-x-1/2 -translate-y-1/2 object-contain opacity-[0.07]" />
        )}
        <div className="absolute inset-x-0 top-0 h-2" style={{ background: a.cores?.primaria || "#7c3aed" }} />
        <div className="relative flex items-start justify-between gap-4 border-b border-gray-300 pb-4">
          <div className="flex items-center gap-3">
            {a.logo_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={a.logo_url} alt="" className="h-16 w-16 shrink-0 object-contain" />
            )}
            <div>
              <h1 className="text-2xl font-extrabold leading-tight">{a.nome}</h1>
              <p className="text-sm text-gray-600">{[a.endereco, a.cidade].filter(Boolean).join(" · ")}</p>
              {a.cnpj && <p className="text-sm text-gray-600">CNPJ {a.cnpj}</p>}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm tracking-widest text-gray-600">RECIBO</p>
            <p className="numero text-2xl font-bold">nº {numero}</p>
            <p className="numero mt-1 rounded-lg px-2 py-1 text-lg font-bold" style={{ background: "#f3f4f6" }}>{dinheiro(valor)}</p>
          </div>
        </div>
        <p className="relative mt-6 text-lg leading-relaxed">
          Recebemos de <b>{nome}</b> a quantia de <b>{dinheiro(valor)}</b> ({porExtenso(valor)}),
          referente à mensalidade de <b>{mes}</b>{c.descricao ? <> — <b>{c.descricao}</b></> : null}, paga em <b>{dataBR(c.pago_em)}</b> por <b>{FORMAS[c.forma] || c.forma}</b>.
        </p>
        <div className="relative mt-14 border-t border-gray-400 pt-2 text-center text-sm text-gray-700">
          {recebedor ? <>{recebedor}<br /><span className="text-gray-500">Professor(a) · {a.nome}</span></> : a.nome}
        </div>
        <p className="relative mt-6 text-center text-xs text-gray-500">{a.cidade ? `${a.cidade}, ` : ""}{dataBR(c.pago_em)} · Recibo gerado pelo app da academia.</p>
      </article>
    </div>
  );
}
