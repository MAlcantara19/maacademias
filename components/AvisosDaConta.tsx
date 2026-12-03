"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { IconeGoogle, googleLigado, ligarGoogle, temGoogle } from "@/lib/google";

const DIA = 86400000;
const adiado = (k: string) => { try { return Number(localStorage.getItem(k) || 0) > Date.now(); } catch { return false; } };
const adiar = (k: string, dias: number) => { try { localStorage.setItem(k, String(Date.now() + dias * DIA)); } catch { /* */ } };

// Início: um cartão de cada vez sobre a conta.
// 1) "Atualização de senha pendente" (senha provisória) — com "não quero alterar agora"
// 2) "Ligue sua conta Google" — mais seguro e rápido; quem prefere o WhatsApp segue igual
export function AvisosDaConta({ perfil, base }: { perfil: any; base: string }) {
  const sb = supabaseNavegador();
  const [qual, setQual] = useState<"senha" | "google" | null>(null);
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!perfil?.boas_vindas_em) return; // as boas-vindas cuidam do primeiro acesso
    if (perfil.trocar_senha && !adiado("ma_adiar_senha")) { setQual("senha"); return; }
    if (adiado("ma_adiar_google")) return;
    (async () => {
      if (!(await googleLigado())) return;
      if (await temGoogle(sb)) return;
      setQual("google");
    })();
  }, [perfil?.id]); // eslint-disable-line

  if (!qual) return null;

  if (qual === "senha") return (
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-alerta/60 bg-painel p-4" role="status">
      <span className="text-3xl" aria-hidden>🔐</span>
      <div className="min-w-0 flex-1">
        <p className="font-bold">Atualização de senha pendente</p>
        <p className="text-sm text-suave">Você ainda usa a senha provisória. Criar uma só sua leva 10 segundos.</p>
      </div>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto">
        <Link href={`${base}/perfil#seguranca`} className="btn flex-1 text-sm sm:flex-none">Trocar agora</Link>
        <button className="btn-sec flex-1 text-sm sm:flex-none" onClick={() => { adiar("ma_adiar_senha", 7); setQual(null); }}>Não quero alterar agora</button>
      </div>
    </section>
  );

  return (
    <section className="space-y-3 rounded-2xl border border-linha bg-painel p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white shadow"><IconeGoogle /></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">Ligue sua conta Google</p>
          <p className="text-sm text-suave">É mais seguro, fácil, prático e rápido: nas próximas vezes você entra com um toque, sem digitar senha.</p>
        </div>
      </div>
      {msg && <p className="text-sm text-alerta">{msg}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-semibold shadow sm:flex-none" style={{ background: "#fff", color: "#1f1f1f" }} disabled={ocupado}
          onClick={async () => { setOcupado(true); setMsg(""); const e = await ligarGoogle(sb, `${base}/perfil?google=ligado`); if (e) { setOcupado(false); setMsg(e); } }}>
          <IconeGoogle /> Ligar com o Google
        </button>
        <button className="btn-sec flex-1 text-sm sm:flex-none" onClick={() => { adiar("ma_adiar_google", 21); setQual(null); }}>Agora não</button>
      </div>
      <p className="text-xs text-suave">Usa iPhone ou prefere o WhatsApp? Tudo certo: o login com WhatsApp e senha continua funcionando. <button className="underline" onClick={() => { adiar("ma_adiar_google", 3650); setQual(null); }}>Não mostrar mais</button></p>
    </section>
  );
}
