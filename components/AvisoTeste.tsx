"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabaseNavegador } from "@/lib/supabase/client";
import { dataBR, hojeISO } from "@/lib/util";

// Faixa no topo do app (só a equipe vê) enquanto a academia está no teste grátis,
// e quando o teste acaba ou a academia é pausada (aí o app fica só para consulta).
export function AvisoTeste({ academia }: { academia: any }) {
  const [zap, setZap] = useState("");
  const status = academia.status || "ativa";
  useEffect(() => {
    if (status === "ativa") return;
    supabaseNavegador().from("plataforma").select("whatsapp").eq("id", 1).maybeSingle()
      .then(({ data }) => setZap(String(data?.whatsapp || "").replace(/\D/g, "")));
  }, [status]);
  if (status === "ativa") return null;

  const hoje = hojeISO();
  const vencido = status !== "teste" || (academia.teste_ate && academia.teste_ate < hoje);
  const dias = academia.teste_ate ? Math.max(0, Math.round((new Date(academia.teste_ate + "T12:00:00").getTime() - new Date(hoje + "T12:00:00").getTime()) / 86400000)) : 0;
  const texto = encodeURIComponent(`Olá! Sou da ${academia.nome} (${location.origin}/${academia.slug}). ${vencido ? "Nosso teste acabou e queremos continuar." : "Estamos no teste grátis e queremos saber dos planos."}`);
  const link = zap ? `https://wa.me/${zap}?text=${texto}` : "";

  return (
    <div className="nao-imprimir mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3 text-sm font-semibold"
      style={{ background: `color-mix(in srgb, var(${vencido ? "--color-erro" : "--color-alerta"}) 18%, transparent)` }} role="status">
      <span>
        {status === "pausada" ? "⏸️ Academia pausada: o app está só para consulta."
          : vencido ? "⌛ O teste grátis acabou: o app está só para consulta até a liberação."
          : `🎁 Teste grátis: ${dias === 0 ? "termina hoje" : `faltam ${dias} dia${dias > 1 ? "s" : ""}`} (até ${dataBR(academia.teste_ate)}).`}
      </span>
      <span className="flex gap-2">
        <Link href="/planos" className="btn-sec px-3 py-1.5 text-sm">Ver planos</Link>
        {link && <a href={link} target="_blank" className="btn px-3 py-1.5 text-sm">{vencido ? "Liberar com o suporte" : "Falar com o suporte"}</a>}
      </span>
    </div>
  );
}
