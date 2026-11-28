"use client";
import { useEffect, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { dataBR, primeiroNome } from "@/lib/util";

const Estrelas = ({ n, onChange }: { n: number; onChange?: (n: number) => void }) => (
  <span className="text-xl" aria-label={`${n} de 5`}>
    {[1, 2, 3, 4, 5].map((i) => onChange
      ? <button key={i} type="button" onClick={() => onChange(i)} aria-label={`${i} estrela(s)`}>{i <= n ? "⭐" : "☆"}</button>
      : <span key={i}>{i <= n ? "⭐" : "☆"}</span>)}
  </span>
);

// Aluno: "Conte como é treinar aqui" (vai para a página depois que o admin aprovar)
export function EscreverDepoimento() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const eu = ctx.meusAlunos.find((x: any) => x.eu) || ctx.meusAlunos[0];
  const [meu, setMeu] = useState<any>(undefined);
  const [texto, setTexto] = useState("");
  const [nota, setNota] = useState(5);
  const [aberto, setAberto] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!eu?.id) return;
    sb.from("depoimentos").select("*").eq("membro_id", eu.id).order("criado_em", { ascending: false }).limit(1).maybeSingle()
      .then(({ data, error }) => setMeu(error ? null : data || null));
  }, [eu?.id]); // eslint-disable-line
  if (!eu?.id || meu === undefined) return null;
  if (meu) return <p className="rounded-2xl bg-painel p-3 text-sm">⭐ Obrigado pelo seu depoimento! {meu.aprovado ? "Ele já está na página da academia." : "A academia vai conferir antes de mostrar na página."}</p>;
  async function enviar() {
    if (texto.trim().length < 10) return setMsg("Escreva pelo menos uma frase.");
    const { error } = await sb.from("depoimentos").insert({ academia_id: ctx.academia.id, membro_id: eu.id, nome: primeiroNome(eu.nome || ctx.perfil?.nome || "Aluno"), texto: texto.trim().slice(0, 600), nota });
    if (error) return setMsg(error.message.includes("depoimentos") ? "Ainda não dá para enviar depoimentos." : error.message);
    setMeu({ aprovado: false });
  }
  return (
    <section className="rounded-2xl bg-painel p-4">
      {!aberto ? (
        <button className="flex w-full items-center justify-between gap-2 text-left" onClick={() => setAberto(true)}>
          <span><b>⭐ Conte como é treinar aqui</b><span className="block text-sm text-suave">Seu depoimento ajuda a academia a crescer.</span></span>
          <span className="btn-sec px-3 py-1 text-sm">Escrever</span>
        </button>
      ) : (
        <div className="space-y-2">
          <p className="font-semibold">⭐ Seu depoimento</p>
          <Estrelas n={nota} onChange={setNota} />
          <textarea className="campo min-h-24" maxLength={600} placeholder="O que você mais gosta nos treinos, nos professores, na turma…" value={texto} onChange={(e) => setTexto(e.target.value)} />
          <p className="text-xs text-suave">Aparece na página da academia com o seu primeiro nome, depois que a academia aprovar.</p>
          {msg && <p className="text-sm text-alerta">{msg}</p>}
          <div className="flex gap-2"><button className="btn" onClick={enviar}>Enviar</button><button className="btn-sec" onClick={() => setAberto(false)}>Agora não</button></div>
        </div>
      )}
    </section>
  );
}

// Admin: aprovar o que aparece na página
export function AprovarDepoimentos() {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const [lista, setLista] = useState<any[] | null>(null);
  const carregar = () => sb.from("depoimentos").select("*").eq("academia_id", ctx.academia.id).order("criado_em", { ascending: false }).then(({ data, error }) => setLista(error ? null : data || []));
  useEffect(() => { carregar(); }, []); // eslint-disable-line
  if (!lista) return null;
  async function aprovar(d: any) { await sb.from("depoimentos").update({ aprovado: !d.aprovado }).eq("id", d.id); carregar(); }
  async function apagar(d: any) { if (confirm("Apagar este depoimento?")) { await sb.from("depoimentos").delete().eq("id", d.id); carregar(); } }
  return (
    <div className="space-y-2">
      <p className="text-xs text-suave">Os alunos escrevem pelo app (no início deles). Os aprovados aparecem na página da academia.</p>
      {!lista.length && <p className="text-sm text-suave">Nenhum depoimento ainda.</p>}
      {lista.map((d) => (
        <div key={d.id} className="rounded-xl bg-painel2 p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span><b>{d.nome}</b> · <Estrelas n={d.nota || 5} /> <span className="text-xs text-suave">{dataBR(String(d.criado_em).slice(0, 10))}</span></span>
            <span className="flex gap-2">
              <button className={d.aprovado ? "btn-sec px-3 py-1 text-sm" : "btn px-3 py-1 text-sm"} onClick={() => aprovar(d)}>{d.aprovado ? "Tirar da página" : "✅ Aprovar"}</button>
              <button className="text-xs text-suave underline" onClick={() => apagar(d)}>apagar</button>
            </span>
          </div>
          <p className="mt-1">“{d.texto}”</p>
        </div>
      ))}
    </div>
  );
}
