"use client";
import { useMsg } from "@/lib/toast";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { liberado } from "@/lib/planos";
import { MESES, hojeISO, primeiroNome, whatsapp } from "@/lib/util";
import { Esqueleto } from "@/components/Esqueleto";

// Aniversariantes do mês: parabéns pronto para o WhatsApp e um cartão (imagem) para baixar ou postar no feed
export default function Aniversarios() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const base = `/${ctx.academia.slug}/app`;
  const hoje = hojeISO();
  const [mes, setMes] = useState(Number(hoje.slice(5, 7)));
  const [lista, setLista] = useState<any[] | null>(null);
  const [cartao, setCartao] = useState<any>(null);
  const [msg, setMsg] = useMsg();
  const [ocupado, setOcupado] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const feed = liberado(ctx.academia, "feed") && ctx.academia.modulos?.feed !== false;
  const cor = ctx.academia.cores?.primaria || "#7c3aed";

  useEffect(() => {
    sb.from("painel_alunos").select("membro_id, nome, apelido, foto_url, nascimento, whatsapp").eq("academia_id", ctx.academia.id).eq("ativo", true).not("nascimento", "is", null)
      .then(({ data }) => setLista(data || []));
  }, []); // eslint-disable-line

  const doMes = useMemo(() => (lista || [])
    .filter((p) => Number(String(p.nascimento).slice(5, 7)) === mes)
    .map((p) => ({ ...p, dia: Number(String(p.nascimento).slice(8, 10)), faz: Number(hoje.slice(0, 4)) - Number(String(p.nascimento).slice(0, 4)) }))
    .sort((x, y) => x.dia - y.dia), [lista, mes, hoje]);
  const ehHoje = (p: any) => mes === Number(hoje.slice(5, 7)) && p.dia === Number(hoje.slice(8, 10));

  async function imagem(): Promise<string | null> {
    if (!ref.current) return null;
    const { toPng } = await import("html-to-image");
    return toPng(ref.current, { pixelRatio: 2, cacheBust: true });
  }
  async function baixar() {
    setOcupado(true);
    try { const url = await imagem(); if (url) { const l = document.createElement("a"); l.href = url; l.download = `parabens-${primeiroNome(cartao.nome).toLowerCase()}.png`; l.click(); } }
    catch { setMsg("Não deu para gerar a imagem neste aparelho."); }
    setOcupado(false);
  }
  async function postar() {
    if (!ctx.membroId) return;
    setOcupado(true); setMsg("");
    try {
      const url = await imagem();
      if (!url) throw new Error("sem imagem");
      const blob = await (await fetch(url)).blob();
      const postId = crypto.randomUUID();
      const r = await sb.from("posts").insert({ id: postId, academia_id: ctx.academia.id, autor_id: ctx.membroId, legenda: `🎂 Parabéns, ${cartao.apelido || primeiroNome(cartao.nome)}! Muitos anos de saúde e muitos treinos! 🥋` });
      if (r.error) throw r.error;
      const caminho = `${ctx.academia.id}/feed/${postId}-0.png`;
      const up = await sb.storage.from("privado").upload(caminho, blob, { contentType: "image/png" });
      if (up.error) throw up.error;
      await sb.from("post_midias").insert({ post_id: postId, tipo: "foto", url: "privado:" + caminho, ordem: 0 });
      await sb.from("post_marcacoes").insert({ post_id: postId, membro_id: cartao.membro_id });
      setMsg("🎉 Postado no feed!");
    } catch (e: any) { setMsg("Não deu para postar: " + (e?.message || e)); }
    setOcupado(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-extrabold">🎂 Aniversariantes</h1>
        <div className="flex items-center gap-1">
          <button className="btn-sec px-3 py-1" onClick={() => setMes(mes === 1 ? 12 : mes - 1)} aria-label="Mês anterior">‹</button>
          <span className="w-28 text-center font-bold">{MESES[mes - 1]}</span>
          <button className="btn-sec px-3 py-1" onClick={() => setMes(mes === 12 ? 1 : mes + 1)} aria-label="Próximo mês">›</button>
        </div>
      </div>
      {msg && <p className="rounded-xl bg-painel p-3 text-sm" role="status">{msg}</p>}

      {cartao && (
        <section className="space-y-3 rounded-2xl bg-painel p-4">
          <div className="flex items-center justify-between"><p className="font-semibold">Cartão de parabéns</p><button className="btn-sec px-3 py-1 text-sm" onClick={() => setCartao(null)}>✕</button></div>
          <div className="flex justify-center">
            <div ref={ref} className="relative flex aspect-square w-80 flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl p-6 text-center text-white" style={{ background: `linear-gradient(140deg, ${cor}, #111827)` }}>
              <div className="absolute inset-x-0 top-0 h-2 bg-black/40" />
              <p className="text-5xl" aria-hidden>🎉</p>
              {cartao.foto_url
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={cartao.foto_url} alt="" className="h-28 w-28 rounded-full border-4 border-white object-cover" />
                : <span className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-white bg-white/20 text-5xl">🥋</span>}
              <p className="text-3xl font-extrabold leading-tight">Parabéns,<br />{cartao.apelido || primeiroNome(cartao.nome)}!</p>
              <p className="text-sm opacity-90">{cartao.faz} anos · {cartao.dia} de {MESES[mes - 1].toLowerCase()}</p>
              <div className="mt-1 flex items-center gap-2 text-sm font-semibold opacity-95">
                {ctx.academia.logo_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={ctx.academia.logo_url} alt="" className="h-7 w-7 rounded object-contain" />}
                {ctx.academia.nome}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button className="btn-sec" disabled={ocupado} onClick={baixar}>⬇️ Baixar imagem</button>
            {feed && ctx.equipe && <button className="btn" disabled={ocupado} onClick={postar}>{ocupado ? "Postando…" : "📸 Postar no feed"}</button>}
          </div>
        </section>
      )}

      {lista === null ? <Esqueleto tipo="lista" /> : !doMes.length ? <p className="text-suave">Ninguém faz aniversário em {MESES[mes - 1].toLowerCase()} (ou falta a data de nascimento no cadastro).</p> : (
        <ul className="space-y-2">
          {doMes.map((p) => {
            const nome = p.apelido || primeiroNome(p.nome);
            const z = whatsapp(p.whatsapp, `Feliz aniversário, ${nome}! 🎉🥋 Toda a ${ctx.academia.nome} deseja muita saúde, alegria e muitos treinos. Parabéns pelos ${p.faz} anos!`);
            return (
              <li key={p.membro_id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-painel p-3" style={ehHoje(p) ? { boxShadow: "0 0 0 2px var(--cor)" } : {}}>
                <span className="numero w-10 text-center text-2xl font-bold">{p.dia}</span>
                {p.foto_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={p.foto_url} alt="" className="h-10 w-10 rounded-full object-cover" />
                  : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-painel2">🥋</span>}
                <span className="min-w-0 flex-1">
                  <Link href={`${base}/alunos/${p.membro_id}`} className="block truncate font-semibold">{p.nome}</Link>
                  <span className="text-sm text-suave">faz {p.faz} anos{ehHoje(p) ? " · 🎂 hoje!" : ""}</span>
                </span>
                {z && <a className="btn-sec px-3 py-1.5 text-sm" target="_blank" href={z}>💬 Parabéns</a>}
                <button className="btn-sec px-3 py-1.5 text-sm" onClick={() => { setMsg(""); setCartao({ ...p }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>🎂 Cartão</button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
