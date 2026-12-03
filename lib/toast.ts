"use client";
import { useCallback } from "react";

// Avisos flutuantes padronizados ("✓ Salvo", "Erro: tente de novo"), vibração leve e "Desfazer".
export type TipoToast = "ok" | "erro" | "info";
export type ToastAcao = { rotulo: string; fazer: () => void };
export type ToastDados = { id: number; texto: string; tipo: TipoToast; ms: number; acao?: ToastAcao };

let seq = 0;

// Vibração curtinha (Android). Cada pessoa pode desligar em Acessibilidade.
export function vibrar(padrao: number | number[] = 12) {
  try {
    if (localStorage.getItem("ma_vibrar") === "off") return;
    (navigator as any).vibrate?.(padrao);
  } catch { /* */ }
}

// Descobre pelo texto se é sucesso, erro ou só informação
export function tipoDoTexto(t: string): TipoToast {
  if (/erro|error|falh|inv[aá]lid|violat|denied|permiss|duplicate|n[aã]o (foi|deu|conseg|pode|tem|encontr|achei)|precisa|preencha|escolha|faltou|falta |sem permiss|rode o /i.test(t)) return "erro";
  if (/salv|pront|enviad|copiad|feito|criad|registrad|confirmad|apagad|removid|atualizad|adicionad|import|gerad|baixa|✓|✅|🎉/i.test(t)) return "ok";
  return "info";
}

export function toast(texto: string, op: { tipo?: TipoToast; ms?: number; acao?: ToastAcao } = {}) {
  if (typeof window === "undefined" || !texto) return;
  const tipo = op.tipo || tipoDoTexto(texto);
  const ms = op.ms ?? (tipo === "erro" ? 7000 : tipo === "ok" ? 3200 : 4500);
  const t: ToastDados = { id: ++seq, texto, tipo, ms, acao: op.acao };
  window.dispatchEvent(new CustomEvent("ma-toast", { detail: t }));
  vibrar(tipo === "erro" ? [30, 50, 30] : tipo === "ok" ? 15 : 8);
}

// Troca o "const [msg, setMsg] = useState('')" das telas: a mensagem vira aviso flutuante
export function useMsg(): [string, (t?: string | null) => void] {
  const set = useCallback((t?: string | null) => { if (t) toast(String(t)); }, []);
  return ["", set];
}

// Apagar com "Desfazer" no lugar do "tem certeza?": some na hora e só apaga de verdade
// depois de alguns segundos. Se a pessoa fechar o app antes, faz o que estava pendente.
const pendentes = new Map<number, () => any>();
export function comDesfazer(texto: string, executar: () => any, op: { aoDesfazer?: () => void; segundos?: number } = {}) {
  let desfeito = false;
  const ms = (op.segundos ?? 6) * 1000;
  const chave = ++seq;
  const rodar = async () => {
    pendentes.delete(chave);
    if (desfeito) return;
    try {
      const r = await executar();
      if (r && r.error) toast("Não deu para concluir: " + r.error.message, { tipo: "erro" });
    } catch (e: any) { toast("Não deu para concluir: " + (e?.message || "erro"), { tipo: "erro" }); }
  };
  const timer = setTimeout(rodar, ms);
  pendentes.set(chave, () => { clearTimeout(timer); return rodar(); });
  toast(texto, { tipo: "info", ms, acao: { rotulo: "Desfazer", fazer: () => { desfeito = true; clearTimeout(timer); pendentes.delete(chave); op.aoDesfazer?.(); toast("Desfeito.", { tipo: "ok", ms: 2000 }); } } });
}
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => { pendentes.forEach((fn) => fn()); pendentes.clear(); });
}
