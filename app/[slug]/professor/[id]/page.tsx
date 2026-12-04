import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { supabaseServidor } from "@/lib/supabase/server";
import { buscarAcademia, corDa } from "@/lib/academia";
import { DIAS, hora, whatsapp } from "@/lib/util";
import { estiloConteudo, modoDoFundo } from "@/lib/coresTema";
import { FaixaTopo } from "@/components/FaixaTopo";

async function dados(slug: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const academia = await buscarAcademia(slug);
  if (!academia) return null;
  const sb = await supabaseServidor();
  const [{ data: linhas }, { data: turmas }, { data: mods }] = await Promise.all([
    sb.from("professores_publicos").select("*").eq("academia_id", academia.id).eq("membro_id", id),
    sb.from("turmas").select("id, nome, publico, modalidade_id, horarios(dia_semana, hora_inicio, hora_fim, tipo_treino)").eq("academia_id", academia.id).eq("professor_id", id).eq("ativa", true),
    sb.from("modalidades").select("id, nome, icone, cor").eq("academia_id", academia.id),
  ]);
  if (!linhas?.length) return null;
  return { academia, p: linhas[0], linhas, turmas: turmas || [], mods: mods || [] };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string; id: string }> }): Promise<Metadata> {
  const { slug, id } = await params;
  const d = await dados(slug, id);
  if (!d) return { title: "Professor" };
  const artes = d.linhas.map((l: any) => d.mods.find((m: any) => m.id === l.modalidade_id)?.nome).filter(Boolean).join(" e ");
  const titulo = `${d.p.nome} — professor de ${artes || "artes marciais"} na ${d.academia.nome}`;
  const desc = d.p.bio || `Aulas de ${artes} com ${d.p.nome}${d.academia.cidade ? ` em ${d.academia.cidade}` : ""}. Agende uma aula experimental.`;
  return { title: titulo, description: desc, openGraph: { title: titulo, description: desc, images: d.p.foto_url ? [d.p.foto_url] : undefined } };
}

// Página pública de cada professor: foto, graduação, bio e os horários das turmas dele
export default async function PaginaProfessor({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const d = await dados(slug, id);
  if (!d) notFound();
  const { academia, p, linhas, turmas, mods } = d;
  const cor = corDa(academia);
  const zap = whatsapp(p.whatsapp_publico, `Olá, professor(a) ${String(p.nome).split(" ")[0]}! Vi sua página na ${academia.nome} e quero saber das aulas.`);
  const grade = [1, 2, 3, 4, 5, 6, 0].map((dia) => ({
    dia,
    aulas: turmas.flatMap((t: any) => (t.horarios || []).filter((h: any) => h.dia_semana === dia).map((h: any) => ({ ...h, turma: t.nome, mod: mods.find((m: any) => m.id === t.modalidade_id) })))
      .sort((x: any, y: any) => String(x.hora_inicio).localeCompare(String(y.hora_inicio))),
  })).filter((x) => x.aulas.length);

  return (
    <div style={{ ["--cor" as any]: cor, ...estiloConteudo(academia) } as any} className="min-h-dvh bg-fundo pb-16 text-texto"
      data-modo={modoDoFundo(academia) || academia.tema?.modo || "escuro"} data-fonte={academia.tema?.fonte || "esportiva"}>
      <main className="mx-auto max-w-3xl space-y-8 px-5 pt-[max(1.5rem,env(safe-area-inset-top))]">
        <Link href={`/${slug}/pagina`} className="text-sm text-suave">← {academia.nome}</Link>
        <header className="flex flex-wrap items-center gap-5">
          {p.foto_url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={p.foto_url} alt="" className="h-32 w-32 rounded-full border-4 object-cover" style={{ borderColor: cor }} />
            : <span className="flex h-32 w-32 items-center justify-center rounded-full text-5xl font-bold text-white" style={{ background: cor }}>{String(p.nome).slice(0, 1)}</span>}
          <div className="min-w-0">
            <h1 className="text-5xl font-extrabold">{p.nome}</h1>
            <div className="mt-2 flex flex-wrap gap-2">
              {linhas.map((l: any) => {
                const m = mods.find((x: any) => x.id === l.modalidade_id);
                return <span key={l.modalidade_id} className="chip" style={{ borderColor: m?.cor || cor }}>{m?.icone} {m?.nome}{l.graduacao ? ` · ${l.graduacao}` : ""}</span>;
              })}
            </div>
          </div>
        </header>
        <FaixaTopo academia={academia} cor={cor} />
        {linhas.find((l: any) => l.bio)?.bio && <p className="whitespace-pre-line text-lg leading-relaxed text-suave">{linhas.find((l: any) => l.bio).bio}</p>}
        <div className="flex flex-wrap gap-2">
          <Link href={`/${slug}#experimental`} className="btn">🥋 Agendar aula experimental</Link>
          {zap && <a href={zap} target="_blank" className="btn-sec">💬 WhatsApp do professor</a>}
        </div>
        {grade.length > 0 && (
          <section>
            <h2 className="text-3xl font-extrabold">Horários</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {grade.map((g) => (
                <div key={g.dia} className="rounded-2xl bg-painel p-3">
                  <p className="mb-2 font-bold">{DIAS[g.dia]}</p>
                  <ul className="space-y-1.5">
                    {g.aulas.map((a: any, i: number) => (
                      <li key={i} className="rounded-xl bg-painel2 p-2 text-sm" style={{ borderLeft: `4px solid ${a.mod?.cor || cor}` }}>
                        <b className="numero">{hora(a.hora_inicio)}–{hora(a.hora_fim)}</b> · {a.turma}{a.tipo_treino ? <span className="text-suave"> · {a.tipo_treino}</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}
        <p className="text-sm text-suave">{academia.nome}{academia.endereco ? ` · ${academia.endereco}` : ""}{academia.cidade ? ` · ${academia.cidade}` : ""}</p>
      </main>
    </div>
  );
}
