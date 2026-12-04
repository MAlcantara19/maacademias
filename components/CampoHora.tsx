"use client";
import { useEffect, useId, useState } from "react";
import { HORAS_PRONTAS, normalizarHora } from "@/lib/horarios";

// Campo de hora com as horas redondas sugeridas (10:00, 10:30…).
// Aceita digitar "10", "10h30" ou "1030": vira 10:00 / 10:30 ao sair do campo.
export function CampoHora({ valor, onChange, rotulo, className = "" }: { valor: string; onChange: (v: string) => void; rotulo: string; className?: string }) {
  const id = useId();
  const [txt, setTxt] = useState(valor || "");
  useEffect(() => { setTxt(valor || ""); }, [valor]);
  const fechar = () => { const n = normalizarHora(txt); setTxt(n || ""); onChange(n); };
  return (
    <>
      <input className={`campo numero ${className}`} inputMode="numeric" placeholder={rotulo} aria-label={rotulo} list={id} value={txt}
        onChange={(e) => { setTxt(e.target.value); const n = /^\d{2}:\d{2}$/.test(e.target.value) ? e.target.value : ""; if (n) onChange(n); }}
        onBlur={fechar} onKeyDown={(e) => { if (e.key === "Enter") fechar(); }} />
      <datalist id={id}>{HORAS_PRONTAS.map((h) => <option key={h} value={h} />)}</datalist>
    </>
  );
}

// Botões de hora pronta (os horários mais comuns de academia)
export function HorasRapidas({ onEscolher, atual }: { onEscolher: (h: string) => void; atual?: string }) {
  const comuns = ["06:00", "07:00", "08:00", "09:00", "10:00", "10:30", "17:00", "18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00"];
  return (
    <div className="flex flex-wrap gap-1">
      {comuns.map((h) => (
        <button key={h} type="button" className="chip numero px-2 py-1 text-xs" onClick={() => onEscolher(h)}
          style={atual === h ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : undefined}>{h}</button>
      ))}
    </div>
  );
}
