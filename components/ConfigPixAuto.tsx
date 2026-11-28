"use client";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { dataBR } from "@/lib/util";

// Personalizar → Mensalidades: ligar o Pix automático com a conta do Mercado Pago da academia.
// O token é gravado e nunca mais aparece (só o servidor usa).
export function ConfigPixAuto({ academiaId }: { academiaId: string }) {
  const sb = supabaseNavegador();
  const [st, setSt] = useState<any>(null);
  const [token, setToken] = useState("");
  const [msg, setMsg] = useState("");
  const carregar = () => sb.rpc("pix_automatico_ativo", { p_academia: academiaId }).then(({ data, error }: any) => setSt(error ? { erro: true } : data || {}));
  useEffect(() => { carregar(); }, []); // eslint-disable-line

  async function salvar(valor: string) {
    setMsg("");
    const { error } = await sb.rpc("salvar_pix_automatico", { p_academia: academiaId, p_token: valor });
    setMsg(error ? error.message : valor ? "✅ Pix automático ligado." : "Pix automático desligado.");
    setToken(""); carregar();
  }

  if (st?.erro) return <p className="text-xs text-suave">Pix automático: rode o ATUALIZAR-35.sql para usar.</p>;
  return (
    <div className="space-y-2 rounded-xl bg-painel2 p-3 text-sm">
      <p className="font-semibold">⚡ Pix automático (Mercado Pago) {st?.ativo && <span className="chip ml-1 text-xs" style={{ borderColor: "var(--color-ok)", color: "var(--color-ok)" }}>ligado{st.teste ? " · teste" : ""}</span>}</p>
      <p className="text-xs text-suave">
        O aluno gera o Pix no app e, quando paga, a mensalidade dá baixa sozinha (sem comprovante). O dinheiro cai na conta do Mercado Pago da academia;
        o Mercado Pago cobra uma pequena taxa por Pix recebido (confira no app deles). Vale para as mensalidades da academia (as cobradas pelos professores continuam com o Pix deles).
      </p>
      {st?.ativo ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-suave">Ligado desde {st.desde ? dataBR(String(st.desde).slice(0, 10)) : "—"}.</span>
          <button className="btn-sec px-3 py-1 text-sm" onClick={() => { if (confirm("Desligar o Pix automático? O token é apagado.")) salvar(""); }}>Desligar</button>
        </div>
      ) : (
        <>
          <ol className="list-decimal space-y-0.5 pl-5 text-xs text-suave">
            <li>Entre em <b>mercadopago.com.br/developers/panel/app</b> com a conta da academia e crie uma aplicação (qualquer nome, ex.: “App da academia”).</li>
            <li>Abra <b>Credenciais de produção</b> e copie o <b>Access Token</b> (começa com APP_USR-).</li>
            <li>Cole aqui e salve. A conta precisa ter uma chave Pix cadastrada no Mercado Pago.</li>
          </ol>
          <div className="flex gap-2">
            <input className="campo" type="password" autoComplete="off" placeholder="APP_USR-…" value={token} onChange={(e) => setToken(e.target.value)} aria-label="Access Token do Mercado Pago" />
            <button className="btn" disabled={!token.trim()} onClick={() => salvar(token.trim())}>Ligar</button>
          </div>
        </>
      )}
      {msg && <p className="text-xs" role="status">{msg}</p>}
    </div>
  );
}
