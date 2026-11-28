"use client";
import { useEffect, useRef, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { QR } from "@/components/QR";
import { dinheiro } from "@/lib/util";

// Pix com confirmação automática (Mercado Pago da academia): gera o QR, fica de olho
// e mostra "Pagamento confirmado" sozinho, sem precisar de comprovante.
export function PixAutomatico({ cobranca, onPago }: { cobranca: any; onPago: () => void }) {
  const sb = supabaseNavegador();
  const [pix, setPix] = useState<{ copia: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [gerando, setGerando] = useState(false);
  const [pago, setPago] = useState(false);
  const vezes = useRef(0);

  async function token() { return (await sb.auth.getSession()).data.session?.access_token || ""; }
  async function gerar() {
    setGerando(true); setMsg("");
    const r = await fetch("/api/pix/criar", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ cobranca_id: cobranca.id }) });
    const j = await r.json().catch(() => ({}));
    setGerando(false);
    if (!r.ok) return setMsg(j.erro || "Não deu para gerar o Pix agora.");
    setPix({ copia: j.copia });
  }
  // confere a cada 5 s (até 15 min) se o pagamento caiu
  useEffect(() => {
    if (!pix || pago) return;
    const t = setInterval(async () => {
      if (++vezes.current > 180) return clearInterval(t);
      const r = await fetch(`/api/pix/status?cobranca=${cobranca.id}`, { headers: { Authorization: `Bearer ${await token()}` } }).catch(() => null);
      const j = await r?.json().catch(() => ({}));
      if (j?.pago) { setPago(true); clearInterval(t); setTimeout(onPago, 2500); }
    }, 5000);
    return () => clearInterval(t);
  }, [pix, pago]); // eslint-disable-line

  if (pago) return <p className="rounded-xl p-4 text-center text-lg font-bold" style={{ background: "color-mix(in srgb, var(--color-ok) 20%, transparent)", color: "var(--color-ok)" }}>✅ Pagamento confirmado! O recibo já está aqui em Mensalidades.</p>;
  if (!pix) return (
    <div className="space-y-1 text-center">
      <button className="btn w-full" disabled={gerando} onClick={gerar}>{gerando ? "Gerando o Pix…" : `⚡ Gerar Pix de ${dinheiro(cobranca.total_atualizado || cobranca.valor)} (confirma sozinho)`}</button>
      <p className="text-xs text-suave">Pagou, caiu: o app dá baixa na hora, sem comprovante.</p>
      {msg && <p className="text-sm text-alerta">{msg}</p>}
    </div>
  );
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <QR texto={pix.copia} tamanho={210} />
      <p className="text-sm text-suave">Abra o app do banco e escaneie, ou copie o código:</p>
      <button className="btn-sec w-full break-all text-xs" onClick={() => navigator.clipboard.writeText(pix.copia).then(() => setMsg("Código Pix copiado!"))}>📋 Copiar Pix copia e cola</button>
      <p className="text-sm font-semibold" style={{ color: "var(--color-alerta)" }}>⏳ Esperando o pagamento… pode deixar esta tela aberta.</p>
      {msg && <p className="text-sm text-suave">{msg}</p>}
    </div>
  );
}
