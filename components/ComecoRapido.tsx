"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabaseNavegador } from "@/lib/supabase/client";
import { DIAS_CURTOS } from "@/lib/util";

// Modalidades prontas, com as faixas na ordem e as cores (dá para mudar depois em Turmas e equipe)
export const MODELOS = [
  { nome: "Judô", icone: "🥋", cor: "#7c3aed", faixas: ["Branca", "Azul", "Amarela", "Laranja", "Verde", "Roxa", "Marrom", "Preta"],
    cores: ["#f5f5f5", "#1d4ed8", "#facc15", "#f97316", "#16a34a", "#7c3aed", "#78350f", "#111111"] },
  { nome: "Jiu-jitsu", icone: "🥋", cor: "#2563eb", faixas: ["Branca", "Azul", "Roxa", "Marrom", "Preta"],
    cores: ["#f5f5f5", "#1d4ed8", "#7c3aed", "#78350f", "#111111"] },
  { nome: "Karatê", icone: "🥋", cor: "#dc2626", faixas: ["Branca", "Amarela", "Vermelha", "Laranja", "Verde", "Roxa", "Marrom", "Preta"],
    cores: ["#f5f5f5", "#facc15", "#dc2626", "#f97316", "#16a34a", "#7c3aed", "#78350f", "#111111"] },
  { nome: "Taekwondo", icone: "🦵", cor: "#0891b2", faixas: ["Branca", "Amarela", "Verde", "Azul", "Vermelha", "Preta"],
    cores: ["#f5f5f5", "#facc15", "#16a34a", "#1d4ed8", "#dc2626", "#111111"] },
  { nome: "Muay Thai", icone: "🥊", cor: "#dc2626", faixas: ["Branco", "Vermelho", "Azul", "Preto"], cores: ["#f5f5f5", "#dc2626", "#1d4ed8", "#111111"] },
  { nome: "Boxe", icone: "🥊", cor: "#b91c1c", faixas: [], cores: [] },
];

// Primeira configuração: o mínimo para a academia começar a usar (3 passos).
// Aparece no início do admin enquanto não houver modalidade ou turma.
export function ComecoRapido({ academia, membroId, temModalidade, onPronto }: {
  academia: any; membroId: string | null; temModalidade: boolean; onPronto: () => void;
}) {
  const sb = supabaseNavegador();
  const [passo, setPasso] = useState(temModalidade ? 3 : 1);
  const [dados, setDados] = useState({ whatsapp: academia.whatsapp || "", cidade: academia.cidade || "", endereco: academia.endereco || "" });
  const [escolhidas, setEscolhidas] = useState<string[]>([]);
  const [turma, setTurma] = useState({ nome: "", modalidade: "", dias: [1, 3] as number[], inicio: "19:00", fim: "20:30" });
  const [mods, setMods] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const [salvando, setSalvando] = useState(false);
  const base = `/${academia.slug}/app`;

  async function passo1() {
    setSalvando(true); setMsg("");
    const { error } = await sb.from("academias").update({ whatsapp: dados.whatsapp || null, cidade: dados.cidade || null, endereco: dados.endereco || null }).eq("id", academia.id);
    setSalvando(false);
    if (error) return setMsg(error.message);
    setPasso(2);
  }
  async function passo2() {
    if (!escolhidas.length) return setMsg("Escolha pelo menos uma modalidade.");
    setSalvando(true); setMsg("");
    const linhas = MODELOS.filter((m) => escolhidas.includes(m.nome)).map((m, i) => ({
      academia_id: academia.id, nome: m.nome, icone: m.icone, cor: m.cor, graduacoes: m.faixas, cores_graduacoes: m.cores, ordem: i + 1,
    }));
    const { data, error } = await sb.from("modalidades").insert(linhas).select("id, nome");
    setSalvando(false);
    if (error) return setMsg(error.message);
    setMods(data || []);
    setTurma((t) => ({ ...t, modalidade: data?.[0]?.id || "", nome: data?.[0] ? `${data[0].nome} Adulto` : "" }));
    setPasso(3);
  }
  async function carregarMods() {
    const { data } = await sb.from("modalidades").select("id, nome").eq("academia_id", academia.id).order("ordem");
    setMods(data || []);
    if (data?.[0] && !turma.modalidade) setTurma((t) => ({ ...t, modalidade: data[0].id, nome: t.nome || `${data[0].nome} Adulto` }));
  }
  useEffect(() => { if (passo === 3 && !mods.length) carregarMods(); }, [passo]); // eslint-disable-line
  async function passo3() {
    if (!turma.nome.trim() || !turma.modalidade) return setMsg("Dê um nome para a turma e escolha a modalidade.");
    if (!turma.dias.length) return setMsg("Marque pelo menos um dia.");
    if (turma.fim <= turma.inicio) return setMsg("O fim precisa ser depois do início.");
    setSalvando(true); setMsg("");
    const { data: t, error } = await sb.from("turmas").insert({ academia_id: academia.id, modalidade_id: turma.modalidade, nome: turma.nome.trim(), professor_id: membroId }).select("id").single();
    if (error || !t) { setSalvando(false); return setMsg(error?.message || "Não consegui criar a turma."); }
    const { error: e2 } = await sb.from("horarios").insert(turma.dias.map((d) => ({ turma_id: t.id, dia_semana: d, hora_inicio: turma.inicio, hora_fim: turma.fim })));
    setSalvando(false);
    if (e2) return setMsg(e2.message);
    setPasso(4);
  }

  if (passo === 4) return (
    <section className="space-y-3 rounded-2xl border-2 p-4" style={{ borderColor: "var(--cor)" }}>
      <h2 className="text-2xl font-bold">🎉 Pronto para começar!</h2>
      <p className="text-suave">A academia já tem modalidade, turma e horário. Agora é só trazer os alunos:</p>
      <div className="flex flex-wrap gap-2">
        <Link href={`${base}/alunos`} className="btn">👥 Cadastrar alunos</Link>
        <Link href={`${base}/chamada`} className="btn-sec">✅ Fazer a primeira chamada</Link>
        <button className="btn-sec" onClick={onPronto}>Fechar</button>
      </div>
    </section>
  );

  const Bolinha = ({ n }: { n: number }) => (
    <span className={`flex h-8 w-8 items-center justify-center rounded-full font-bold ${passo === n ? "text-white" : passo > n ? "bg-ok text-white" : "bg-painel2 text-suave"}`} style={passo === n ? { background: "var(--cor)" } : {}}>{passo > n ? "✓" : n}</span>
  );
  return (
    <section className="space-y-4 rounded-2xl border-2 p-4" style={{ borderColor: "var(--cor)" }}>
      <div>
        <h2 className="text-2xl font-bold">Comece em 3 passos</h2>
        <p className="text-sm text-suave">O mínimo para usar o app no próximo treino. O resto (logo, cores, planos, avisos) dá para fazer depois.</p>
      </div>
      <div className="flex items-center gap-2 text-sm">
        <Bolinha n={1} /> Academia <span className="h-px flex-1 bg-linha" /> <Bolinha n={2} /> Modalidade <span className="h-px flex-1 bg-linha" /> <Bolinha n={3} /> Turma
      </div>

      {passo === 1 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="rotulo">WhatsApp da academia</label><input className="campo" type="tel" placeholder="5524999999999" value={dados.whatsapp} onChange={(e) => setDados({ ...dados, whatsapp: e.target.value })} /></div>
          <div><label className="rotulo">Cidade</label><input className="campo" placeholder="Três Rios - RJ" value={dados.cidade} onChange={(e) => setDados({ ...dados, cidade: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="rotulo">Endereço</label><input className="campo" placeholder="Rua, número, bairro" value={dados.endereco} onChange={(e) => setDados({ ...dados, endereco: e.target.value })} /></div>
          <div className="flex gap-2 sm:col-span-2">
            <button className="btn" disabled={salvando} onClick={passo1}>Continuar</button>
            <button className="btn-sec" onClick={() => setPasso(2)}>Pular</button>
          </div>
        </div>
      )}

      {passo === 2 && (
        <div className="space-y-3">
          <p className="text-sm">Quais lutas a academia ensina? As faixas já vêm na ordem certa.</p>
          <div className="flex flex-wrap gap-2">
            {MODELOS.map((m) => {
              const on = escolhidas.includes(m.nome);
              return (
                <button key={m.nome} type="button" role="checkbox" aria-checked={on} className="chip"
                  onClick={() => setEscolhidas(on ? escolhidas.filter((x) => x !== m.nome) : [...escolhidas, m.nome])}
                  style={on ? { background: m.cor, borderColor: m.cor, color: "#fff" } : {}}>
                  {on ? "✓ " : ""}{m.icone} {m.nome}
                </button>
              );
            })}
          </div>
          {escolhidas.includes("Judô") && <p className="text-xs text-suave">No judô, a tabela de pesos 2026 (Sub-9 ao Veterano) já vem junto.</p>}
          <p className="text-xs text-suave">Outra luta? Crie depois em Turmas e equipe.</p>
          <div className="flex gap-2">
            <button className="btn" disabled={salvando} onClick={passo2}>{salvando ? "Salvando…" : "Continuar"}</button>
            <button className="btn-sec" onClick={() => setPasso(1)}>Voltar</button>
          </div>
        </div>
      )}

      {passo === 3 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="rotulo">Modalidade</label>
            <select className="campo" value={turma.modalidade} onChange={(e) => setTurma({ ...turma, modalidade: e.target.value })}>
              {mods.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
          </div>
          <div><label className="rotulo">Nome da turma</label><input className="campo" placeholder="Ex.: Judô Kids, Adulto noite" value={turma.nome} onChange={(e) => setTurma({ ...turma, nome: e.target.value })} /></div>
          <div className="sm:col-span-2">
            <label className="rotulo">Dias</label>
            <div className="flex flex-wrap gap-1">
              {DIAS_CURTOS.map((d, i) => {
                const on = turma.dias.includes(i);
                return <button key={d} type="button" role="checkbox" aria-checked={on} className="chip" onClick={() => setTurma({ ...turma, dias: on ? turma.dias.filter((x) => x !== i) : [...turma.dias, i].sort() })}
                  style={on ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>{d}</button>;
              })}
            </div>
          </div>
          <div><label className="rotulo">Começa</label><input className="campo" type="time" value={turma.inicio} onChange={(e) => setTurma({ ...turma, inicio: e.target.value })} /></div>
          <div><label className="rotulo">Termina</label><input className="campo" type="time" value={turma.fim} onChange={(e) => setTurma({ ...turma, fim: e.target.value })} /></div>
          <p className="text-xs text-suave sm:col-span-2">Você fica como professor desta turma. Dá para trocar e criar outras turmas depois.</p>
          <div className="flex gap-2 sm:col-span-2">
            <button className="btn" disabled={salvando} onClick={passo3}>{salvando ? "Criando…" : "Criar a turma"}</button>
            {!temModalidade && <button className="btn-sec" onClick={() => setPasso(2)}>Voltar</button>}
          </div>
        </div>
      )}
      {msg && <p className="text-sm text-alerta">{msg}</p>}
    </section>
  );
}
