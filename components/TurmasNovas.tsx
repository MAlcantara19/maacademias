"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { DIAS, hojeISO, hora } from "@/lib/util";
import { linkMaps, turmaNova } from "@/lib/horarios";

// Início: turma nova (etiqueta "Nova") ou horário que vai começar em breve — para quem vê
// o app ficar sabendo e, quem sabe, querer participar. Sem notificação: só o cartão.
export function TurmasNovas({ academia, base }: { academia: any; base: string }) {
  const [lista, setLista] = useState<any[]>([]);
  useEffect(() => {
    supabaseNavegador().from("turmas").select("*, modalidades(nome, cor, icone), horarios(*)").eq("academia_id", academia.id).eq("ativa", true)
      .then(({ data, error }) => {
        if (error) return;
        const hoje = hojeISO(), limite = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
        setLista((data || []).map((t: any) => {
          const comeca = (t.horarios || []).map((h: any) => String(h.vale_de || "")).filter((d: string) => d > hoje && d <= limite).sort()[0] || null;
          return { ...t, comeca };
        }).filter((t: any) => turmaNova(t) || t.comeca).slice(0, 4));
      }, () => {});
  }, [academia.id]);
  if (!lista.length) return null;
  const ddmm = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
  return (
    <section className="space-y-2">
      <h2 className="text-xl font-bold">🆕 Novidades nas turmas</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        {lista.map((t) => {
          const hs = [...(t.horarios || [])].sort((a: any, b: any) => a.dia_semana - b.dia_semana);
          const local = hs.find((h: any) => h.local)?.local;
          const maps = linkMaps(academia, local);
          return (
            <Link key={t.id} href={`${base}/turmas/${t.id}`} className="block rounded-2xl p-4 text-white shadow transition hover:-translate-y-0.5"
              style={{ background: `linear-gradient(135deg, ${t.modalidades?.cor || "var(--cor)"}, #111827)` }}>
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide">
                <span className="rounded-full bg-amber-400 px-2 py-0.5 text-black">{turmaNova(t) ? "Turma nova" : "Vai começar"}</span>
                {t.comeca && <span>começa {ddmm(t.comeca)}</span>}
              </p>
              <p className="mt-1 text-2xl font-extrabold">{t.modalidades?.icone} {t.nome}</p>
              {t.publico && <p className="text-sm opacity-90">{t.publico}</p>}
              {hs.length > 0 && <p className="numero mt-1 text-sm">{Array.from(new Set(hs.map((h: any) => DIAS[h.dia_semana].slice(0, 3)))).join(", ")} · {hora(hs[0].hora_inicio)}</p>}
              {local && <p className="text-sm opacity-90">📍 {local}{maps ? " · ver no Maps" : ""}</p>}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
