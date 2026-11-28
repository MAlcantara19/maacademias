"use client";
import { useEffect, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { dinheiro } from "@/lib/util";

export type ItemCobranca = { id: string; nome: string; telefone?: string | null; texto: string; total: number };

// Cobrar todos os atrasados: pelo WhatsApp do sistema (se configurado) de uma vez,
// ou um por um pelo WhatsApp do professor, com o próximo já pronto.
export function CobrarEmLote({ itens, onFechar }: { itens: ItemCobranca[]; onFechar: () => void }) {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const [auto, setAuto] = useState<boolean | null>(null);
  const [feitos, setFeitos] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState("");
  const [enviando, setEnviando] = useState(false);
  const comFone = itens.filter((i) => String(i.telefone || "").replace(/\D/g, "").length >= 10);
  const semFone = itens.filter((i) => !comFone.includes(i));
  const proximo = comFone.find((i) => !feitos[i.id]);

  useEffect(() => { fetch("/api/cobrar-lote").then((r) => r.json()).then((j) => setAuto(!!j.automatico)).catch(() => setAuto(false)); }, []);

  const link = (i: ItemCobranca) => {
    const t = String(i.telefone || "").replace(/\D/g, "");
    return `https://wa.me/${t.length <= 11 ? "55" + t : t}?text=${encodeURIComponent(i.texto)}`;
  };
  async function automatico() {
    if (!confirm(`Mandar a cobrança para ${comFone.length} pessoa(s) pelo WhatsApp do sistema?`)) return;
    setEnviando(true); setMsg("");
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch("/api/cobrar-lote", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify({ academia_id: ctx.academia.id, itens: comFone.map((i) => ({ nome: i.nome, telefone: i.telefone, texto: i.texto })) }),
    });
    const j = await r.json().catch(() => ({}));
    setEnviando(false);
    if (!r.ok) return setMsg(j.erro || "Não deu certo.");
    setFeitos(Object.fromEntries(comFone.map((i) => [i.id, true])));
    setMsg(`✅ ${j.enviados} mensagem(ns) enviada(s).${j.falhas?.length ? ` Não foi: ${j.falhas.join(", ")}.` : ""}`);
  }

  return (
    <section className="space-y-3 rounded-2xl border-2 bg-painel p-4" style={{ borderColor: "var(--color-alerta)" }}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold">📣 Cobrar todos os atrasados</h2>
          <p className="text-sm text-suave">{comFone.length} com WhatsApp · total {dinheiro(itens.reduce((s, i) => s + i.total, 0))}</p>
        </div>
        <button className="btn-sec shrink-0 px-3 py-1 text-sm" onClick={onFechar} aria-label="Fechar">✕</button>
      </div>
      {auto && <button className="btn w-full" disabled={enviando || !comFone.length} onClick={automatico}>{enviando ? "Enviando…" : `🤖 Mandar para todos pelo WhatsApp do sistema (${comFone.length})`}</button>}
      {msg && <p className="text-sm" role="status">{msg}</p>}
      {proximo ? (
        <div className="space-y-2 rounded-xl bg-painel2 p-3">
          <p className="text-sm text-suave">{auto ? "Ou um por um, pelo seu WhatsApp:" : "Um por um, pelo seu WhatsApp (o próximo já fica pronto):"} {Object.keys(feitos).length} de {comFone.length}</p>
          <a className="btn w-full" target="_blank" href={link(proximo)} onClick={() => setFeitos((f) => ({ ...f, [proximo.id]: true }))}>💬 Mandar para {proximo.nome} · {dinheiro(proximo.total)}</a>
          <button className="w-full text-sm text-suave underline" onClick={() => setFeitos((f) => ({ ...f, [proximo.id]: true }))}>Pular</button>
        </div>
      ) : comFone.length > 0 && <p className="text-sm font-semibold" style={{ color: "var(--color-ok)" }}>✅ Todo mundo com WhatsApp foi cobrado.</p>}
      <ul className="flex flex-wrap gap-1.5 text-xs">
        {comFone.map((i) => <li key={i.id} className="chip" style={feitos[i.id] ? { opacity: 0.5 } : {}}>{feitos[i.id] ? "✓ " : ""}{i.nome}</li>)}
      </ul>
      {semFone.length > 0 && <p className="text-xs text-suave">Sem WhatsApp no cadastro: {semFone.map((i) => i.nome).join(", ")}.</p>}
    </section>
  );
}
