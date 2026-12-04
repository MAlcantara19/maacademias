"use client";
import type { TelaGuia as T } from "@/lib/guias";

// Celular desenhado com uma tela de exemplo (só ilustração: não são dados reais)
export function TelaGuia({ tela, cor }: { tela: T; cor: string }) {
  return (
    <div className="mx-auto w-full max-w-[17rem] rounded-[2.2rem] border-[6px] border-[#262626] bg-[#171717] p-1.5 shadow-2xl" aria-hidden>
      <div className="mx-auto mb-1.5 h-1.5 w-16 rounded-full bg-[#404040]" />
      <div className="min-h-[19rem] overflow-hidden rounded-[1.6rem] bg-[#ffffff] text-[#171717]">
        <Conteudo tela={tela} cor={cor} />
      </div>
    </div>
  );
}

function Barra({ titulo, cor }: { titulo: string; cor: string }) {
  return <div className="px-3 py-2.5 text-sm font-bold text-[#ffffff]" style={{ background: cor }}>{titulo}</div>;
}

function Dedo({ direita = 4 }: { direita?: number | string }) {
  return <span className="pointer-events-none absolute text-2xl motion-safe:animate-bounce" style={{ right: direita, bottom: -18 }}>👆</span>;
}

function Botao({ rotulo, cor }: { rotulo: string; cor: string }) {
  return (
    <div className="relative mt-3">
      <div className="rounded-xl px-3 py-2.5 text-center text-sm font-bold text-[#ffffff] shadow ring-4" style={{ background: cor, ["--tw-ring-color" as any]: `color-mix(in srgb, ${cor} 35%, transparent)` }}>{rotulo}</div>
      <Dedo />
    </div>
  );
}

function Conteudo({ tela, cor }: { tela: T; cor: string }) {
  switch (tela.t) {
    case "botao":
      return (
        <div>
          <Barra titulo={tela.tela} cor={cor} />
          <div className="space-y-2 p-3">
            {(tela.linhas || []).map((l) => <div key={l} className="rounded-lg bg-[#f5f5f5] px-3 py-2 text-xs">{l}</div>)}
            <Botao rotulo={tela.rotulo} cor={cor} />
          </div>
        </div>
      );
    case "lista":
      return (
        <div>
          <Barra titulo={tela.tela} cor={cor} />
          <ul className="space-y-1.5 p-3">
            {tela.itens.map(([i, t, d], k) => (
              <li key={k} className="relative flex items-center gap-2 rounded-lg px-2 py-2 text-xs"
                style={{ background: tela.destaque === k ? `color-mix(in srgb, ${cor} 16%, white)` : "#f5f5f5", outline: tela.destaque === k ? `2px solid ${cor}` : undefined }}>
                <span className="text-base">{i}</span><span className="flex-1 font-semibold">{t}</span>{d && <span className="text-[10px] text-[#737373]">{d}</span>}
                {tela.destaque === k && !tela.botao && <Dedo direita="40%" />}
              </li>
            ))}
          </ul>
          {tela.botao && <div className="px-3 pb-3"><Botao rotulo={tela.botao} cor={cor} /></div>}
        </div>
      );
    case "campos":
      return (
        <div>
          <Barra titulo={tela.tela} cor={cor} />
          <div className="space-y-2 p-3">
            {tela.campos.map(([r, v]) => (
              <div key={r}><p className="text-[10px] font-semibold uppercase text-[#737373]">{r}</p><div className="rounded-lg border border-[#d4d4d4] px-2 py-1.5 text-xs">{v}</div></div>
            ))}
            <Botao rotulo={tela.botao} cor={cor} />
          </div>
        </div>
      );
    case "pix":
      return (
        <div>
          <Barra titulo="Pagar com Pix" cor={cor} />
          <div className="space-y-2 p-3 text-center">
            <p className="text-2xl font-extrabold">{tela.valor}</p>
            <div className="mx-auto grid h-28 w-28 grid-cols-7 gap-0.5 rounded-lg border-4 border-[#171717] bg-[#ffffff] p-1">
              {Array.from({ length: 49 }, (_, k) => <span key={k} className={(k * 7 + (k % 5) * 3) % 3 === 0 || [0, 1, 7, 8, 5, 6, 12, 13, 35, 36, 42, 43].includes(k) ? "bg-[#171717]" : ""} />)}
            </div>
            <p className="truncate rounded bg-[#f5f5f5] px-2 py-1 font-mono text-[9px]">00020126580014br.gov.bcb.pix…</p>
            <Botao rotulo="📋 Copiar Pix copia e cola" cor={cor} />
          </div>
        </div>
      );
    case "comprovante":
      return (
        <div className="p-3">
          <div className="rounded-2xl border-2 border-dashed border-[#10b981] bg-[#ecfdf5] p-3 text-center">
            <p className="text-4xl">🧾</p>
            <p className="text-sm font-extrabold uppercase tracking-wide text-[#047857]">Comprovante de pagamento</p>
            <p className="text-[10px] text-[#047857]">EXEMPLO · Pix</p>
            <p className="mt-2 text-3xl font-extrabold">{tela.valor}</p>
            <div className="mt-2 space-y-1 text-left text-[11px]">
              <p><b>De:</b> {tela.nome}</p><p><b>Para:</b> Sua academia</p><p><b>Quando:</b> {tela.data}</p>
              <p className="font-mono text-[9px] text-[#737373]">ID E1234567820261205194200000</p>
            </div>
          </div>
          <Botao rotulo="Avisar que paguei" cor={cor} />
        </div>
      );
    case "aviso":
      return (
        <div className="flex min-h-[19rem] flex-col bg-gradient-to-b from-[#bae6fd] to-[#a5b4fc] p-3">
          <p className="mt-2 text-center text-3xl font-light text-[#ffffff]">19:42</p>
          <div className="mt-6 rounded-2xl bg-[#ffffffe6] p-3 shadow-lg backdrop-blur motion-safe:animate-[pulse_2s_ease-in-out_2]">
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-[#737373]"><span className="inline-block h-3 w-3 rounded" style={{ background: cor }} /> Academia · agora</p>
            <p className="mt-1 text-sm font-bold">{tela.titulo}</p>
            <p className="text-xs">{tela.texto}</p>
          </div>
        </div>
      );
    case "recibo":
      return (
        <div className="p-3">
          <div className="rounded-2xl border border-[#e5e5e5] p-3 text-center shadow-sm">
            <div className="mx-auto mb-1 flex h-10 w-10 items-center justify-center rounded-full text-xl text-[#ffffff]" style={{ background: cor }}>🥋</div>
            <p className="text-xs font-bold uppercase text-[#737373]">Recibo nº 128</p>
            <p className="mt-1 text-2xl font-extrabold">{tela.valor}</p>
            <p className="text-xs">Recebemos de <b>{tela.nome}</b> a mensalidade de dezembro.</p>
            <p className="mt-2 inline-block rounded-full bg-[#d1fae5] px-3 py-1 text-xs font-bold text-[#047857]">✓ Paga</p>
          </div>
          <div className="relative mt-3 rounded-xl bg-[#25D366] px-3 py-2.5 text-center text-sm font-bold text-[#ffffff]">💬 Mandar no WhatsApp<Dedo /></div>
        </div>
      );
  }
}
