"use client";
import { useMsg } from "@/lib/toast";
import { useEffect, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { dinheiro, primeiroNome } from "@/lib/util";

// Aba "Pix e planos": quem cobra cada modalidade, o Pix de cada uma e os planos.
// Ex.: na ATS, o judô é cobrado pelo professor de judô (com o Pix dele) e o jiu-jitsu pela academia.
export function PixEPlanos({ mods, planos, equipe, onMudou }: { mods: any[]; planos: any[]; equipe: any[]; onMudou: () => void }) {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const a = ctx.academia;
  const porProf = !!a.mensalidade_por_professor;
  const eu = ctx.membroId;
  const [form, setForm] = useState<Record<string, any>>({});
  const [meuPix, setMeuPix] = useState({ chave: "", nome: "" });
  const [novo, setNovo] = useState<any>(null);
  const [msg, setMsg] = useMsg();

  useEffect(() => {
    setForm(Object.fromEntries(mods.map((m) => [m.id, { cobrador_id: m.cobrador_id || "", pix_chave: m.pix_chave || "", pix_nome: m.pix_nome || "" }])));
  }, [mods]);
  useEffect(() => {
    const x = equipe.find((e) => e.id === eu);
    if (x) setMeuPix({ chave: x.pix_chave || "", nome: x.pix_nome || "" });
  }, [equipe, eu]);

  const profs = equipe.filter((e) => e.papel === "professor");
  const nome = (id?: string | null) => { const x = equipe.find((e) => e.id === id); return x ? x.perfis?.nome : ""; };
  const minhas = mods.filter((m) => m.cobrador_id && m.cobrador_id === eu);
  const visiveis = ctx.admin ? mods : minhas;
  const muda = (id: string, k: string, v: string) => setForm((f) => ({ ...f, [id]: { ...f[id], [k]: v } }));

  // O Pix que o aluno vai ver, se o campo da modalidade ficar vazio
  function pixQueVale(m: any) {
    const f = form[m.id] || {};
    if (f.pix_chave) return `${f.pix_chave} (desta modalidade)`;
    const cob = equipe.find((e) => e.id === (f.cobrador_id || null));
    if (cob) return cob.pix_chave ? `${cob.pix_chave} (Pix de ${primeiroNome(cob.perfis?.nome)})` : `⚠️ ${primeiroNome(cob.perfis?.nome)} ainda não cadastrou o Pix`;
    return a.pix_chave ? `${a.pix_chave} (Pix da academia)` : "⚠️ a academia ainda não tem Pix (Personalizar academia)";
  }

  async function salvarMod(m: any) {
    const f = form[m.id] || {};
    if (ctx.admin) {
      const { error } = await sb.from("modalidades").update({
        cobrador_id: porProf ? f.cobrador_id || null : m.cobrador_id || null,
        pix_chave: f.pix_chave?.trim() || null, pix_nome: f.pix_nome?.trim() || null,
      }).eq("id", m.id);
      setMsg(error ? error.message : `${m.nome}: salvo.`);
    } else {
      const { data, error } = await sb.rpc("salvar_pix_modalidade", { p_modalidade: m.id, p_chave: f.pix_chave || "", p_nome: f.pix_nome || "" });
      setMsg(error ? error.message : data ? `Pix do ${m.nome} salvo.` : "Não foi possível salvar.");
    }
    onMudou();
  }
  async function salvarMeuPix() {
    const { data, error } = await sb.rpc("salvar_meu_pix", { p_academia: a.id, p_chave: meuPix.chave, p_nome: meuPix.nome });
    setMsg(error ? error.message : data ? "Seu Pix foi salvo." : "Não foi possível salvar.");
    onMudou();
  }
  async function salvarPlano() {
    if (!novo?.nome || !novo?.valor) return setMsg("Preencha o nome e o valor do plano.");
    const mod = mods.find((m) => m.id === novo.modalidade_id);
    const dono = ctx.admin ? (porProf ? mod?.cobrador_id || null : null) : eu;
    const { error } = await sb.from("planos").insert({
      academia_id: a.id, nome: novo.nome, valor: Number(String(novo.valor).replace(",", ".")), descricao: novo.descricao || null,
      modalidade_id: novo.modalidade_id || null, professor_id: dono,
    });
    setMsg(error ? error.message : "Plano criado.");
    setNovo(null); onMudou();
  }
  async function desativar(p: any) {
    if (!confirm(`Tirar o plano “${p.nome}” da lista? Quem já tem esse plano continua pagando igual.`)) return;
    await sb.from("planos").update({ ativo: false }).eq("id", p.id); onMudou();
  }

  const meusPlanos = planos.filter((p) => ctx.admin || p.professor_id === eu);
  const modsParaPlano = ctx.admin ? mods : (minhas.length ? minhas : mods);

  return (
    <div className="space-y-5">
      {msg && <p className="rounded-xl bg-painel p-3 text-sm" role="status">{msg}</p>}

      <section className="space-y-3 rounded-2xl bg-painel p-4">
        <div>
          <h2 className="text-2xl font-bold">💠 Pix de cada modalidade</h2>
          <p className="text-sm text-suave">
            {porProf ? "Escolha quem cobra cada modalidade (a academia ou um professor) e o Pix que o aluno vai ver. " : "Se uma modalidade recebe em outra conta, coloque o Pix dela aqui. "}
            Vazio = usa o Pix de quem cobra. O app não confirma o pagamento sozinho: o aluno avisa e junta o comprovante.
          </p>
        </div>
        {visiveis.map((m) => {
          const f = form[m.id] || {};
          return (
            <div key={m.id} className="space-y-2 rounded-xl bg-painel2 p-3" style={{ borderLeft: `4px solid ${m.cor || "var(--cor)"}` }}>
              <p className="font-semibold">{m.icone} {m.nome}</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {ctx.admin && porProf && (
                  <label className="text-sm">Quem cobra
                    <select className="campo mt-1" value={f.cobrador_id || ""} onChange={(e) => muda(m.id, "cobrador_id", e.target.value)}>
                      <option value="">A academia</option>
                      {profs.map((p) => <option key={p.id} value={p.id}>{p.perfis?.nome}</option>)}
                    </select>
                  </label>
                )}
                <label className="text-sm">Chave Pix
                  <input className="campo mt-1" placeholder="CPF, e-mail, celular ou aleatória" value={f.pix_chave || ""} onChange={(e) => muda(m.id, "pix_chave", e.target.value)} />
                </label>
                <label className="text-sm">Nome no Pix
                  <input className="campo mt-1" placeholder="Opcional" value={f.pix_nome || ""} onChange={(e) => muda(m.id, "pix_nome", e.target.value)} />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-suave">
                <span>O aluno vê: {pixQueVale(m)}</span>
                <button className="btn text-sm" onClick={() => salvarMod(m)}>Salvar</button>
              </div>
            </div>
          );
        })}
        {!visiveis.length && <p className="text-sm text-suave">{ctx.admin ? "Cadastre as modalidades em Turmas e equipe." : "Nenhuma modalidade está com você para cobrar. Peça para o admin escolher você em “Quem cobra”."}</p>}
      </section>

      {porProf && ctx.equipe && !ctx.admin && (
        <section className="space-y-2 rounded-2xl bg-painel p-4 text-sm">
          <p className="font-semibold">Seu Pix pessoal</p>
          <p className="text-xs text-suave">Vale para as suas mensalidades quando a modalidade não tem um Pix próprio.</p>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input className="campo" placeholder="Chave Pix" value={meuPix.chave} onChange={(e) => setMeuPix({ ...meuPix, chave: e.target.value })} />
            <input className="campo" placeholder="Nome que aparece no Pix" value={meuPix.nome} onChange={(e) => setMeuPix({ ...meuPix, nome: e.target.value })} />
            <button className="btn" onClick={salvarMeuPix}>Salvar</button>
          </div>
        </section>
      )}

      <section className="rounded-2xl bg-painel p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-2xl font-bold">{ctx.admin ? "Planos" : "Meus planos"}</h2>
          <button className="btn-sec text-sm" onClick={() => setNovo({ modalidade_id: modsParaPlano[0]?.id || "" })}>Novo plano</button>
        </div>
        {novo && (
          <div className="mb-3 grid gap-2 sm:grid-cols-5">
            <input className="campo sm:col-span-2" placeholder="Nome (ex.: Judô 2x por semana)" value={novo.nome || ""} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
            <input className="campo" inputMode="decimal" placeholder="Valor" value={novo.valor || ""} onChange={(e) => setNovo({ ...novo, valor: e.target.value })} />
            <select className="campo" value={novo.modalidade_id || ""} onChange={(e) => setNovo({ ...novo, modalidade_id: e.target.value })} aria-label="Modalidade">
              {ctx.admin && <option value="">Várias modalidades</option>}
              {modsParaPlano.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
            <div className="flex gap-2"><button className="btn" onClick={salvarPlano}>Salvar</button><button className="btn-sec" onClick={() => setNovo(null)}>✕</button></div>
          </div>
        )}
        <ul className="space-y-1">
          {meusPlanos.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2">
              <span className="min-w-0">
                {p.nome}
                <span className="text-sm text-suave"> · {mods.find((m) => m.id === p.modalidade_id)?.nome || "várias modalidades"}{porProf && ctx.admin ? ` · ${p.professor_id ? `prof. ${primeiroNome(nome(p.professor_id))}` : "academia"}` : ""}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="numero">{dinheiro(p.valor)}</span>
                <button className="text-xs text-suave underline" onClick={() => desativar(p)}>tirar</button>
              </span>
            </li>
          ))}
          {!meusPlanos.length && <li className="text-sm text-suave">Nenhum plano ainda. Crie um (ex.: “Judô 2x por semana — R$ 120”).</li>}
        </ul>
      </section>
    </div>
  );
}
