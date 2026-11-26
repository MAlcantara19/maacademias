"use client";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { type ArquivoDrive, casar, idDaPasta, imagemDrive, lerPasta } from "@/lib/fichasDrive";

type Ligacao = { tec: any; arq: ArquivoDrive };
const CHAVE_LINK = "ma_fichas_drive";

// Técnicas → "Trazer fichas do Drive": lê a pasta das fichas e grava a imagem em cada técnica
// pelo nome do arquivo ("Kesa Gatame.jpg" → Kesa-gatame). Pode rodar de novo quando subir fichas novas.
export function FichasDrive({ tecnicas, onPronto, onFechar }: { tecnicas: any[]; onPronto: () => void; onFechar: () => void }) {
  const sb = supabaseNavegador();
  const [link, setLink] = useState("");
  const [chave, setChave] = useState("");
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState("");
  const [res, setRes] = useState<{ ligar: Ligacao[]; jaTem: Ligacao[]; sem: { nome: string; sugestao?: string }[]; pdfs: number } | null>(null);
  const [trocar, setTrocar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [feito, setFeito] = useState("");

  useEffect(() => { try { setLink(localStorage.getItem(CHAVE_LINK) || ""); } catch {} }, []);

  async function ler() {
    const pasta = idDaPasta(link);
    if (!pasta) return setErro("Cole o link da pasta do Drive (…/drive/folders/…).");
    setLendo(true); setErro(""); setRes(null); setFeito("");
    try { localStorage.setItem(CHAVE_LINK, link); } catch {}
    try {
      const arqs = await lerPasta(pasta, chave.trim() || undefined);
      const fotos = arqs.filter((a) => a.tipo === "foto").sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
      const usados = new Set<string>();
      const ligar: Ligacao[] = [], jaTem: Ligacao[] = [], sem: { nome: string; sugestao?: string }[] = [];
      for (const a of fotos) {
        const r = casar(a.nome, tecnicas);
        const tec = r.id && tecnicas.find((t) => t.id === r.id);
        if (!tec) { sem.push({ nome: a.nome, sugestao: r.sugestao }); continue; }
        if (usados.has(tec.id)) continue; // a 1ª ficha de cada técnica (as outras ficam no Drive)
        usados.add(tec.id);
        (tec.imagem_url ? jaTem : ligar).push({ tec, arq: a });
      }
      setRes({ ligar, jaTem, sem, pdfs: arqs.filter((a) => a.tipo === "pdf").length });
    } catch (e: any) {
      const m = String(e?.message || e);
      setErro(m.includes("GOOGLE_API_KEY") ? "O servidor ainda não tem a chave do Google. Cole a chave no campo abaixo (ou peça para colocar GOOGLE_API_KEY na Vercel)."
        : m.includes("referer") || m.includes("Referer") ? "A chave do Google não aceita este site. No Google Cloud, adicione o endereço do MA na chave (Restrições de sites)."
        : m.includes("not found") || m.includes("Pasta") ? "Não achei a pasta. Ela está compartilhada como “Qualquer pessoa com o link pode ver”?" : m);
    } finally { setLendo(false); }
  }

  async function gravar() {
    if (!res) return;
    const lista = trocar ? [...res.ligar, ...res.jaTem] : res.ligar;
    if (!lista.length) return;
    setSalvando(true);
    let ok = 0;
    for (const l of lista) {
      const { error } = await sb.from("tecnicas").update({ imagem_url: imagemDrive(l.arq.id) }).eq("id", l.tec.id);
      if (!error) ok++;
    }
    setSalvando(false);
    setFeito(`${ok} técnica(s) com ficha.`);
    setRes(null);
    onPronto();
  }

  return (
    <section className="space-y-3 rounded-2xl border border-linha bg-painel p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold">📥 Trazer fichas do Drive</h2>
          <p className="text-sm text-suave">Cada imagem da pasta vai para a técnica com o mesmo nome (ex.: “Kesa Gatame.jpg” → Kesa-gatame). A pasta precisa estar como “Qualquer pessoa com o link pode ver”.</p>
        </div>
        <button className="btn-sec shrink-0 px-3 py-1 text-sm" onClick={onFechar} aria-label="Fechar">✕</button>
      </div>
      <input className="campo" placeholder="https://drive.google.com/drive/folders/…" value={link} onChange={(e) => setLink(e.target.value)} />
      <details className="text-sm">
        <summary className="cursor-pointer text-suave">Chave do Google (só se o servidor ainda não tiver)</summary>
        <input className="campo mt-2" placeholder="AIza…" value={chave} onChange={(e) => setChave(e.target.value)} autoComplete="off" />
        <p className="mt-1 text-xs text-suave">A mesma chave usada no site do Dojô serve, se o endereço do MA estiver liberado nela. Não fica guardada.</p>
      </details>
      <button className="btn" onClick={ler} disabled={lendo}>{lendo ? "Lendo a pasta…" : "Ler a pasta"}</button>
      {erro && <p className="text-sm text-alerta">{erro}</p>}
      {feito && <p className="text-sm text-ok">✅ {feito}</p>}

      {res && (
        <div className="space-y-3 text-sm">
          <p><b>{res.ligar.length}</b> ficha(s) novas para ligar · {res.jaTem.length} técnica(s) já têm imagem · {res.sem.length} arquivo(s) sem técnica{res.pdfs ? ` · ${res.pdfs} PDF(s) ignorados` : ""}</p>
          {(res.ligar.length > 0 || (trocar && res.jaTem.length > 0)) && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {(trocar ? [...res.ligar, ...res.jaTem] : res.ligar).slice(0, 30).map((l) => (
                <figure key={l.tec.id} className="overflow-hidden rounded-lg bg-painel2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`https://drive.google.com/thumbnail?id=${l.arq.id}&sz=w300`} alt={l.tec.nome} className="aspect-square w-full object-cover" loading="lazy" />
                  <figcaption className="truncate p-1 text-[11px]">{l.tec.nome_original || l.tec.nome}</figcaption>
                </figure>
              ))}
            </div>
          )}
          {res.jaTem.length > 0 && <label className="flex items-center gap-2"><input type="checkbox" checked={trocar} onChange={(e) => setTrocar(e.target.checked)} /> Trocar também a imagem das {res.jaTem.length} que já têm</label>}
          {res.sem.length > 0 && (
            <details>
              <summary className="cursor-pointer text-suave">Arquivos que não casaram com nenhuma técnica ({res.sem.length})</summary>
              <ul className="mt-1 space-y-0.5 text-xs">
                {res.sem.map((s) => <li key={s.nome}>{s.nome}{s.sugestao ? <span className="text-suave"> · parece “{s.sugestao}”? Renomeie o arquivo no Drive.</span> : null}</li>)}
              </ul>
            </details>
          )}
          <button className="btn" onClick={gravar} disabled={salvando || !(res.ligar.length || (trocar && res.jaTem.length))}>
            {salvando ? "Gravando…" : `Ligar ${trocar ? res.ligar.length + res.jaTem.length : res.ligar.length} ficha(s)`}
          </button>
        </div>
      )}
    </section>
  );
}
