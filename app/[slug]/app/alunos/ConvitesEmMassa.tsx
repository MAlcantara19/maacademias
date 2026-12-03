"use client";
import { useEffect, useMemo, useState } from "react";
import { useCtx } from "@/lib/contexto";
import { supabaseNavegador } from "@/lib/supabase/client";
import { gerarConvite, textoDoAcesso } from "@/components/AcessoPronto";
import { primeiroNome } from "@/lib/util";
import { Esqueleto } from "@/components/Esqueleto";

type Linha = { perfil: string; nome: string; telefone?: string | null; de: string[]; codigo?: string; erro?: string };
const CHAVE = "ma_convites_enviados";

// Convites em massa: todo mundo da turma (ou da academia) que ainda não tem login.
// Criança: o convite vai para o responsável (um só por família, mesmo com irmãos).
export function ConvitesEmMassa({ onFechar }: { onFechar: () => void }) {
  const ctx = useCtx();
  const sb = supabaseNavegador();
  const [turmas, setTurmas] = useState<any[]>([]);
  const [turma, setTurma] = useState("");
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [gerando, setGerando] = useState(0);
  const [enviados, setEnviados] = useState<Record<string, boolean>>({});
  const [copiado, setCopiado] = useState(false);
  const origem = typeof window !== "undefined" ? window.location.origin : "";

  useEffect(() => {
    try { setEnviados(JSON.parse(localStorage.getItem(CHAVE) || "{}")); } catch { /* */ }
    sb.from("turmas").select("id, nome").eq("academia_id", ctx.academia.id).eq("ativa", true).order("nome").then(({ data }) => setTurmas(data || []));
  }, []); // eslint-disable-line

  async function montar() {
    setLinhas(null);
    let q = sb.from("painel_alunos").select("membro_id, perfil_id, nome, idade, whatsapp, tem_login, ativo").eq("academia_id", ctx.academia.id).eq("ativo", true);
    if (turma) {
      const { data: mats } = await sb.from("matriculas").select("membro_id").eq("turma_id", turma).eq("status", "ativa");
      q = q.in("membro_id", (mats || []).map((m: any) => m.membro_id).concat("00000000-0000-0000-0000-000000000000"));
    }
    const { data: alunos } = await q.order("nome");
    const ids = (alunos || []).map((a: any) => a.perfil_id);
    const resps: any[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data } = await sb.from("responsaveis").select("dependente_id, principal, perfis!responsavel_id(id, nome, telefone, user_id)").in("dependente_id", ids.slice(i, i + 100));
      resps.push(...(data || []));
    }
    const mapa = new Map<string, Linha>();
    for (const a of alunos || []) {
      const rs = resps.filter((r) => r.dependente_id === a.perfil_id).sort((x, y) => Number(!!y.principal) - Number(!!x.principal));
      const crianca = (a.idade ?? 99) < 18 && rs.length > 0;
      if (crianca) {
        if (rs.some((r) => r.perfis?.user_id)) continue; // responsável já entra
        const r = rs[0].perfis;
        const l = mapa.get(r.id) || { perfil: r.id, nome: r.nome, telefone: r.telefone, de: [] };
        l.de.push(primeiroNome(a.nome));
        mapa.set(r.id, l);
      } else if (!a.tem_login) {
        mapa.set(a.perfil_id, { perfil: a.perfil_id, nome: a.nome, telefone: a.whatsapp, de: [] });
      }
    }
    setLinhas(Array.from(mapa.values()));
  }
  useEffect(() => { montar(); }, [turma]); // eslint-disable-line

  async function gerarTodos() {
    if (!linhas) return;
    const novas = [...linhas];
    for (let i = 0; i < novas.length; i++) {
      if (novas[i].codigo) continue;
      setGerando(i + 1);
      const c = await gerarConvite(sb, novas[i].perfil, ctx.academia.id);
      novas[i] = { ...novas[i], codigo: c.codigo, erro: c.erro };
      setLinhas([...novas]);
    }
    setGerando(0);
  }
  function marcar(cod: string) {
    const n = { ...enviados, [cod]: true };
    setEnviados(n);
    try { localStorage.setItem(CHAVE, JSON.stringify(n)); } catch { /* */ }
  }
  const prontos = (linhas || []).filter((l) => l.codigo);
  const listaTexto = useMemo(() => [
    `🥋 Acesso ao app da ${ctx.academia.nome}`, "Cada um abre o SEU link, confirma que é você e entra com o Google:", "",
    ...prontos.map((l) => `• ${l.nome}${l.de.length ? ` (resp. de ${l.de.join(", ")})` : ""}: ${origem}/convite/${l.codigo}`),
  ].join("\n"), [prontos, origem, ctx.academia.nome]);

  return (
    <section className="space-y-3 rounded-2xl border border-linha bg-painel p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold">🔗 Convites em massa</h2>
          <p className="text-sm text-suave">Quem ainda não tem login recebe um link: confirma que é ele e entra com o Google (ou cria e-mail e senha). Criança: o convite vai para o responsável.</p>
        </div>
        <button className="btn-sec shrink-0 px-3 py-1 text-sm" onClick={onFechar} aria-label="Fechar">✕</button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select className="campo w-auto" value={turma} onChange={(e) => setTurma(e.target.value)} aria-label="Turma">
          <option value="">Todos os alunos</option>
          {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
        {linhas && linhas.length > 0 && (
          <button className="btn" disabled={!!gerando} onClick={gerarTodos}>
            {gerando ? `Gerando ${gerando} de ${linhas.length}…` : prontos.length === linhas.length ? "✓ Links prontos" : `Gerar ${linhas.length} link(s)`}
          </button>
        )}
        {prontos.length > 0 && (
          <button className="btn-sec" onClick={() => navigator.clipboard.writeText(listaTexto).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 2000); })}>
            {copiado ? "✓ Copiado" : "📋 Copiar a lista (para o grupo da turma)"}
          </button>
        )}
      </div>
      {!linhas ? <Esqueleto tipo="lista" /> : !linhas.length ? <p className="text-suave">Todo mundo aqui já tem login. 🎉</p> : (
        <ul className="space-y-1.5">
          {linhas.map((l) => {
            const tel = String(l.telefone || "").replace(/\D/g, "");
            const texto = l.codigo ? textoDoAcesso({ nome: l.nome, academia: ctx.academia.nome, convite: l.codigo }, origem) : "";
            const enviado = l.codigo && enviados[l.codigo];
            return (
              <li key={l.perfil} className={`flex flex-wrap items-center gap-2 rounded-xl bg-painel2 p-2 ${enviado ? "opacity-60" : ""}`}>
                <span className="min-w-0 flex-1">
                  <b>{l.nome}</b>{l.de.length > 0 && <span className="text-sm text-suave"> · responsável de {l.de.join(", ")}</span>}
                  {!tel && <span className="text-xs text-suave"> · sem WhatsApp</span>}
                  {l.erro && <span className="block text-xs text-alerta">{l.erro}</span>}
                </span>
                {l.codigo && (
                  <a className={enviado ? "btn-sec px-3 py-1.5 text-sm" : "btn px-3 py-1.5 text-sm"} target="_blank" onClick={() => marcar(l.codigo!)}
                    href={`https://wa.me/${tel.length >= 10 ? (tel.length <= 11 ? "55" + tel : tel) : ""}?text=${encodeURIComponent(texto)}`}>
                    {enviado ? "✓ Enviado" : "💬 Mandar"}
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-suave">O WhatsApp não deixa mandar tudo de uma vez: toque em “Mandar” de um em um (o app marca quem já foi), ou copie a lista e mande no grupo da turma.</p>
    </section>
  );
}
