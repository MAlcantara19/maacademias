"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { DIAS, MESES, dataBR, primeiroNome } from "@/lib/util";
import { FaixaDesenho } from "@/components/FaixaDesenho";
import { Esqueleto } from "@/components/Esqueleto";
import { Vazio } from "@/components/Vazio";
import { FigurinhaAtleta } from "@/components/FigurinhaAtleta";
import { toast } from "@/lib/toast";

// "Seu ano no tatame": retrospectiva estilo stories (toque para passar), com imagem final para o Instagram
export default function Pagina() {
  return <Suspense fallback={<Esqueleto tipo="ficha" />}><Retrospectiva /></Suspense>;
}

function anoPadrao() {
  const h = new Date();
  return h.getMonth() >= 10 ? h.getFullYear() : h.getFullYear() - 1; // de novembro em diante, o ano que está acabando
}

function Retrospectiva() {
  const ctx = useCtx();
  const qs = useSearchParams();
  const base = `/${ctx.academia.slug}/app`;
  const cor = ctx.academia.cores?.primaria || "#7c3aed";
  const [membro, setMembro] = useState<string>(qs.get("membro") || ctx.meusAlunos?.[0]?.id || "");
  const [ano, setAno] = useState<number>(Number(qs.get("ano")) || anoPadrao());
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [i, setI] = useState(0);
  const [pausa, setPausa] = useState(false);
  const final = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!membro) return;
    setD(null); setErro(""); setI(0);
    supabaseNavegador().rpc("retrospectiva", { p_membro: membro, p_ano: ano }).then(({ data, error }) => {
      if (error) setErro(/function|retrospectiva/.test(error.message) ? "A retrospectiva precisa do ATUALIZAR-36.sql no banco." : error.message);
      else setD(data);
    });
  }, [membro, ano]);

  const slides = d ? montarSlides(d, ano) : [];
  const total = slides.length;
  const avancar = useCallback(() => setI((x) => Math.min(x + 1, total - 1)), [total]);
  useEffect(() => {
    if (!d || pausa || i >= total - 1) return;
    const t = setTimeout(avancar, 5500);
    return () => clearTimeout(t);
  }, [i, d, pausa, total, avancar]);

  async function baixar(compartilhar: boolean) {
    if (!final.current) return;
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(final.current, { pixelRatio: 3, cacheBust: true });
      const blob = await (await fetch(url)).blob();
      const arq = new File([blob], `meu-${ano}-no-tatame.png`, { type: "image/png" });
      if (compartilhar && (navigator as any).canShare?.({ files: [arq] })) await (navigator as any).share({ files: [arq], title: `Meu ${ano} no tatame` });
      else { const a = document.createElement("a"); a.href = url; a.download = arq.name; a.click(); toast("Imagem baixada. Agora é só postar!", { tipo: "ok" }); }
    } catch { /* cancelou */ }
  }

  const escolha = (
    <div className="flex flex-wrap items-center gap-2">
      {(ctx.meusAlunos?.length || 0) > 1 && ctx.meusAlunos.map((a: any) => (
        <button key={a.id} className="chip" style={membro === a.id ? { borderColor: "var(--cor)", background: "color-mix(in srgb, var(--cor) 20%, transparent)" } : undefined} onClick={() => setMembro(a.id)}>{primeiroNome(a.apelido || a.nome)}</button>
      ))}
      <select className="campo w-auto py-1.5 text-sm" value={ano} onChange={(e) => setAno(Number(e.target.value))} aria-label="Ano">
        {[0, 1, 2, 3].map((k) => new Date().getFullYear() - k).map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  );

  if (!membro) return (
    <div className="space-y-4"><h1 className="text-4xl font-extrabold">🎉 Retrospectiva</h1>
      <Vazio icone="🎉" titulo="Escolha um aluno" texto="Abra a ficha do aluno e toque em “Retrospectiva” para ver o ano dele no tatame." acao={{ rotulo: "Ir para Alunos", href: `${base}/alunos` }} /></div>
  );
  if (erro) return <div className="space-y-4"><h1 className="text-4xl font-extrabold">🎉 Retrospectiva</h1><Vazio icone="🛠️" titulo="Quase lá" texto={erro} /></div>;
  if (!d) return <Esqueleto tipo="ficha" />;

  const s = slides[i];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-extrabold">🎉 {ano} no tatame</h1>
        {escolha}
      </div>
      <div className="mx-auto w-full max-w-sm">
        <div className="relative aspect-[9/16] w-full select-none overflow-hidden rounded-3xl text-white shadow-2xl"
          style={{ background: s.fundo || `linear-gradient(160deg, ${cor} 0%, #0b1020 75%)` }}
          onPointerDown={() => setPausa(true)} onPointerUp={() => setPausa(false)} onPointerLeave={() => setPausa(false)}>
          <div className="absolute inset-x-3 top-3 z-10 flex gap-1">
            {slides.map((_, k) => (
              <span key={k} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
                {k < i && <span className="block h-full w-full bg-white" />}
                {k === i && <span key={`${i}-${pausa}`} className="story-barra block h-full w-full bg-white" style={{ animationDuration: i >= total - 1 ? "0.3s" : "5.5s", animationPlayState: pausa ? "paused" : "running" }} />}
              </span>
            ))}
          </div>
          <div className="absolute left-3 top-6 z-10 flex items-center gap-2 text-xs font-semibold opacity-90">
            {d.academia?.logo_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={d.academia.logo_url} alt="" className="h-6 w-6 rounded-md bg-white/15 object-contain" />}
            {d.academia?.nome}
          </div>
          <div key={i} className="ma-entra absolute inset-0 flex flex-col items-center justify-center gap-3 px-7 pt-10 text-center">{s.conteudo}</div>
          {i === total - 1 ? null : <>
            <button className="absolute inset-y-0 left-0 z-[5] w-1/3" aria-label="Anterior" onClick={() => setI(Math.max(0, i - 1))} />
            <button className="absolute inset-y-0 right-0 z-[5] w-2/3" aria-label="Próximo" onClick={avancar} />
          </>}
        </div>
        {i === total - 1 && (
          <div className="mt-3 space-y-3">
            <div className="flex gap-2">
              <button className="btn-sec flex-1" onClick={() => setI(0)}>↺ Ver de novo</button>
              <button className="btn flex-1" onClick={() => baixar(true)}>📤 Postar</button>
            </div>
            <button className="btn-sec w-full text-sm" onClick={() => baixar(false)}>⬇️ Baixar imagem (story)</button>
          </div>
        )}
      </div>

      {/* imagem para postar (fica fora da tela, no tamanho de story) */}
      <div className="pointer-events-none fixed -left-[9999px] top-0" aria-hidden>
        <div ref={final} style={{ width: 360, height: 640, background: `linear-gradient(160deg, ${cor} 0%, #0b1020 80%)` }} className="flex flex-col items-center justify-between p-7 text-center text-white">
          <div className="flex items-center gap-2 text-sm font-semibold">
            {d.academia?.logo_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={d.academia.logo_url} alt="" className="h-8 w-8 rounded-lg bg-white/15 object-contain" />}
            {d.academia?.nome}
          </div>
          <div className="space-y-2">
            <p className="text-sm uppercase tracking-[.3em] opacity-80">Meu {ano} no tatame</p>
            {d.foto_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={d.foto_url} alt="" crossOrigin="anonymous" className="mx-auto h-28 w-28 rounded-full object-cover" style={{ boxShadow: `0 0 0 4px ${d.faixa_atual?.cor || "#fff"}` }} />}
            <p className="text-3xl font-extrabold" style={{ fontFamily: "var(--font-titulo)" }}>{d.apelido || d.nome}</p>
            {d.faixa_atual && <div className="mx-auto w-48 rounded-xl bg-white/90 p-1"><FaixaDesenho cor={d.faixa_atual.cor} faixa={d.faixa_atual.faixa} modalidade={d.faixa_atual.modalidade} graus={d.faixa_atual.grau} largura={180} /></div>}
          </div>
          <div className="grid w-full grid-cols-2 gap-2">
            {[[d.treinos, "treinos"], [d.horas, "horas de tatame"], [d.semanas_seguidas, "semanas seguidas"], [(d.medalhas?.ouro || 0) + (d.medalhas?.prata || 0) + (d.medalhas?.bronze || 0), "medalhas"]].map(([v, r]) => (
              <div key={String(r)} className="rounded-2xl bg-white/12 p-2" style={{ background: "rgba(255,255,255,.12)" }}><p className="text-3xl font-extrabold" style={{ fontFamily: "var(--font-titulo)" }}>{v ?? 0}</p><p className="text-[11px] uppercase opacity-80">{r}</p></div>
            ))}
          </div>
          <p className="text-xs opacity-70">Feito com o app da {d.academia?.nome}</p>
        </div>
      </div>

      <section className="rounded-2xl bg-painel p-4">
        <h2 className="mb-3 text-2xl font-bold">⭐ Cartão de atleta</h2>
        <FigurinhaAtleta membroId={membro} academia={ctx.academia} cor={cor} />
      </section>
    </div>
  );
}

type Slide = { conteudo: React.ReactNode; fundo?: string };
function montarSlides(d: any, ano: number): Slide[] {
  const nome = primeiroNome(d.apelido || d.nome);
  const l: Slide[] = [];
  const Grande = ({ v, r }: { v: any; r: string }) => <div className="story-numero"><p className="text-8xl font-extrabold leading-none" style={{ fontFamily: "var(--font-titulo)" }}>{v}</p><p className="mt-1 text-lg opacity-90">{r}</p></div>;
  l.push({ conteudo: <>
    {d.foto_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={d.foto_url} alt="" className="story-numero h-32 w-32 rounded-full object-cover" style={{ boxShadow: `0 0 0 5px ${d.faixa_atual?.cor || "#fff"}` }} />}
    <p className="text-sm uppercase tracking-[.3em] opacity-80">Retrospectiva</p>
    <h2 className="text-5xl font-extrabold leading-tight">{nome}, seu {ano} no tatame</h2>
    <p className="opacity-80">Toque para passar →</p>
  </> });
  if (!d.treinos) {
    l.push({ conteudo: <>
      <p className="text-6xl">🌱</p>
      <h2 className="text-4xl font-extrabold">Seu começo</h2>
      <p className="text-lg opacity-90">{d.desde ? `Com a gente desde ${dataBR(d.desde)}.` : "Bem-vindo(a) à equipe!"} Os treinos registrados no app aparecem aqui no ano que vem.</p>
      {d.faixa_atual && <div className="rounded-2xl bg-white/90 p-2"><FaixaDesenho cor={d.faixa_atual.cor} faixa={d.faixa_atual.faixa} modalidade={d.faixa_atual.modalidade} graus={d.faixa_atual.grau} largura={220} /></div>}
    </> });
  } else {
    l.push({ conteudo: <>
      <p className="text-lg opacity-90">Você pisou no tatame</p>
      <Grande v={d.treinos} r={d.treinos === 1 ? "vez" : "vezes"} />
      <p className="text-lg opacity-90">São <b>{d.horas} horas</b> de treino em <b>{d.dias} dias</b> diferentes.</p>
    </>, fundo: "linear-gradient(160deg, #f97316, #7c2d12)" });
    if (d.mes_forte) {
      const max = Math.max(1, ...(d.por_mes || []));
      l.push({ conteudo: <>
        <p className="text-lg opacity-90">Seu mês mais forte foi</p>
        <h2 className="story-numero text-6xl font-extrabold">{MESES[d.mes_forte.mes - 1]}</h2>
        <p className="opacity-90">{d.mes_forte.treinos} treinos só nele</p>
        <div className="mt-3 flex h-28 w-full items-end gap-1">
          {(d.por_mes || []).map((n: number, k: number) => (
            <div key={k} className="flex flex-1 flex-col items-center gap-1">
              <div className="w-full rounded-t-md" style={{ height: `${Math.max(4, (n / max) * 100)}%`, background: k + 1 === d.mes_forte.mes ? "#fff" : "rgba(255,255,255,.4)", transition: "height .6s" }} />
              <span className="text-[10px] opacity-80">{MESES[k][0]}</span>
            </div>
          ))}
        </div>
      </>, fundo: "linear-gradient(160deg, #2563eb, #0b1020)" });
    }
    l.push({ conteudo: <>
      <p className="text-lg opacity-90">Seu jeito de treinar</p>
      {d.dia_semana != null && <p className="story-numero text-5xl font-extrabold">{DIAS[d.dia_semana]}</p>}
      <p className="text-lg opacity-90">é o seu dia favorito{d.horario ? <>, quase sempre às <b>{d.horario}</b></> : null}.</p>
      {d.turma && <p className="rounded-full bg-white/15 px-4 py-1.5">Turma do coração: <b>{d.turma}</b></p>}
    </>, fundo: "linear-gradient(160deg, #16a34a, #052e16)" });
    if (d.semanas_seguidas > 1) l.push({ conteudo: <>
      <p className="text-6xl">🔥</p>
      <Grande v={d.semanas_seguidas} r="semanas seguidas treinando" />
      <p className="opacity-90">Constância é o que faz a faixa mudar.</p>
    </>, fundo: "linear-gradient(160deg, #dc2626, #450a0a)" });
    if (d.colega) l.push({ conteudo: <>
      <p className="text-lg opacity-90">Seu parceiro(a) de treino</p>
      {d.colega.foto_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={d.colega.foto_url} alt="" className="story-numero h-28 w-28 rounded-full object-cover ring-4 ring-white/70" />}
      <h2 className="text-4xl font-extrabold">{d.colega.nome}</h2>
      <p className="opacity-90">Vocês treinaram juntos <b>{d.colega.juntos} vezes</b>.</p>
    </>, fundo: "linear-gradient(160deg, #7c3aed, #1e1b4b)" });
  }
  if ((d.graduacoes || []).length) l.push({ conteudo: <>
    <p className="text-lg opacity-90">Suas graduações em {ano}</p>
    <ul className="w-full space-y-2">
      {d.graduacoes.slice(-4).map((g: any, k: number) => (
        <li key={k} className="story-numero flex items-center gap-3 rounded-2xl bg-white/12 p-2 text-left" style={{ background: "rgba(255,255,255,.12)", animationDelay: `${k * 0.15}s` }}>
          <span className="rounded-xl bg-white/90 p-1"><FaixaDesenho cor={g.cor} faixa={g.faixa} modalidade={g.modalidade} graus={g.grau} largura={84} /></span>
          <span><b className="block">Faixa {String(g.faixa).toLowerCase()}{g.grau ? ` · ${g.grau}º grau` : ""}</b><span className="text-sm opacity-80">{dataBR(g.data)}</span></span>
        </li>
      ))}
    </ul>
  </>, fundo: "linear-gradient(160deg, #78350f, #0b1020)" });
  const m = d.medalhas || {};
  if ((m.campeonatos || 0) > 0) l.push({ conteudo: <>
    <p className="text-lg opacity-90">Nos campeonatos</p>
    <div className="story-numero flex gap-4 text-6xl">{m.ouro ? <span>🥇<b className="block text-3xl">{m.ouro}</b></span> : null}{m.prata ? <span>🥈<b className="block text-3xl">{m.prata}</b></span> : null}{m.bronze ? <span>🥉<b className="block text-3xl">{m.bronze}</b></span> : null}{!m.ouro && !m.prata && !m.bronze ? <span>💪</span> : null}</div>
    <p className="text-lg opacity-90">{m.campeonatos} campeonato{m.campeonatos > 1 ? "s" : ""}. Subir no tatame já é coragem.</p>
  </>, fundo: "linear-gradient(160deg, #ca8a04, #1c1917)" });
  l.push({ conteudo: <>
    <p className="text-6xl">🥋</p>
    <h2 className="text-4xl font-extrabold">Bora pra {ano + 1}?</h2>
    <p className="text-lg opacity-90">Poste sua retrospectiva e marque a academia!</p>
    <div className="grid w-full grid-cols-2 gap-2 text-center">
      <div className="rounded-2xl p-2" style={{ background: "rgba(255,255,255,.12)" }}><p className="text-3xl font-extrabold">{d.treinos || 0}</p><p className="text-xs uppercase opacity-80">treinos</p></div>
      <div className="rounded-2xl p-2" style={{ background: "rgba(255,255,255,.12)" }}><p className="text-3xl font-extrabold">{(d.graduacoes || []).length}</p><p className="text-xs uppercase opacity-80">graduações</p></div>
    </div>
  </> });
  return l;
}

