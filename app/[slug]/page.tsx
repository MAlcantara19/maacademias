import Link from "next/link";
import { BarraPiloto } from "@/components/TrocaConta";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { supabaseServidor } from "@/lib/supabase/server";
import { buscarAcademia, corDa, modulo } from "@/lib/academia";
import { DIAS_CURTOS, DIAS, hora, whatsapp, dataHoraBR } from "@/lib/util";
import { FaixaTopo } from "@/components/FaixaTopo";
import { estiloConteudo, modoDoFundo } from "@/lib/coresTema";
import { fotosPublicas } from "@/lib/galeriaPublica";
import { Avatar } from "@/components/Avatar";
import { FormExperimental } from "./FormExperimental";
import { BotaoWhats } from "@/components/BotaoWhats";
import { EfeitosTela } from "@/components/EfeitosTela";
import { efeitoDaTemporada } from "@/lib/efeitos";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const a = await buscarAcademia(slug);
  if (!a) return { title: "Academia" };
  // "Judô e Jiu-jitsu em Três Rios — ATS Team": ajuda a aparecer no Google
  let artes = "";
  try {
    const sb = await supabaseServidor();
    const { data } = await sb.from("modalidades").select("nome").eq("academia_id", a.id).eq("ativa", true).order("ordem").limit(4);
    const n = (data || []).map((m: any) => m.nome);
    artes = n.length > 1 ? `${n.slice(0, -1).join(", ")} e ${n[n.length - 1]}` : n[0] || "";
  } catch { /* */ }
  const cidade = String(a.cidade || "").split(/[-,]/)[0].trim();
  const titulo = `${artes ? `${artes}${cidade ? ` em ${cidade}` : ""} — ` : ""}${a.nome}`;
  const desc = String(a.slogan || a.sobre || `Horários, professores e aula experimental da ${a.nome}${cidade ? ` em ${cidade}` : ""}.`).slice(0, 160);
  return {
    title: titulo, description: desc,
    alternates: { canonical: `/${slug}` },
    openGraph: { title: titulo, description: desc, type: "website", locale: "pt_BR", siteName: a.nome },
    twitter: { card: "summary_large_image", title: titulo, description: desc },
  };
}

// Se algo der errado ao montar a página, mostra uma versão simples (nome, WhatsApp)
// em vez da tela de erro, e anota o motivo real em "Atividade e erros" do master.
export default async function PaginaAcademia(props: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // /ats abre direto o app para quem já é da academia (ou o master); a página pública fica em /ats/site
  const [{ slug: s0 }, sp] = await Promise.all([props.params, props.searchParams]);
  if (!sp?.site) {
    let destino: string | null = null;
    try {
      const sb = await supabaseServidor();
      const { data: u } = await sb.auth.getUser();
      if (u?.user) {
        // eu ou meus dependentes (o responsável também cai direto no app)
        const [{ data: eMaster }, { data: meus }] = await Promise.all([sb.rpc("sou_master"), sb.rpc("meus_membros")]);
        const ids = (Array.isArray(meus) ? meus : []).map((x: any) => (typeof x === "string" ? x : x?.meus_membros)).filter(Boolean);
        const vinc = !eMaster && ids.length ? (await sb.from("membros").select("id, academias!inner(slug)").in("id", ids).eq("academias.slug", s0).eq("ativo", true).limit(1)).data : null;
        if (eMaster || (vinc || []).length) destino = `/${s0}/app`;
      }
    } catch { /* sem sessão: mostra a página pública */ }
    if (destino) redirect(destino);
  }
  try {
    return await Conteudo(props);
  } catch (e: any) {
    if (typeof e?.digest === "string" && e.digest.startsWith("NEXT_")) throw e; // notFound/redirect
    const { slug } = await props.params;
    let master = false;
    try {
      const sb = await supabaseServidor();
      master = !!(await sb.rpc("sou_master")).data;
      await sb.from("erros_app").insert({ pagina: `/${slug}`, mensagem: `[servidor] ${String(e?.message || e).slice(0, 480)}`, detalhe: String(e?.stack || "").slice(0, 2000), navegador: "servidor" });
    } catch { /* sem conexão */ }
    const a = await buscarAcademia(slug).catch(() => null);
    if (!a) notFound();
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 p-6" style={{ ["--cor" as any]: corDa(a) }}>
        <h1 className="text-5xl font-extrabold">{String(a.nome || "")}</h1>
        {a.slogan && <p className="text-suave">{String(a.slogan)}</p>}
        <p className="text-suave">A página completa está sendo ajustada. Fale com a academia:</p>
        {a.whatsapp && <a className="btn w-fit" href={`https://wa.me/${String(a.whatsapp).replace(/\D/g, "")}`} target="_blank">WhatsApp</a>}
        <Link href="/login" className="btn-sec w-fit">Área do aluno</Link>
        {master && <pre className="mt-4 whitespace-pre-wrap rounded-xl bg-painel p-3 text-xs text-alerta">Só o master vê isto — motivo: {String(e?.message || e)}{"\n"}{String(e?.stack || "").split("\n").slice(0, 6).join("\n")}</pre>}
      </main>
    );
  }
}

async function Conteudo({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const bruta = await buscarAcademia(slug);
  if (!bruta) notFound();
  // dados "limpos": número é número, texto é texto (evita quebrar a página com dado estranho)
  const num = (v: any) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const txt = (v: any) => (v === null || v === undefined ? "" : typeof v === "string" ? v : String(v));
  const academia: any = {
    ...bruta, nome: txt(bruta.nome), slogan: txt(bruta.slogan), sobre: txt(bruta.sobre), endereco: txt(bruta.endereco), cidade: txt(bruta.cidade),
    latitude: num(bruta.latitude), longitude: num(bruta.longitude), maps_url: txt(bruta.maps_url), instagram: txt(bruta.instagram), whatsapp: txt(bruta.whatsapp),
    tema: bruta.tema && typeof bruta.tema === "object" ? bruta.tema : {}, cores: bruta.cores && typeof bruta.cores === "object" ? bruta.cores : {},
  };
  const supabase = await supabaseServidor();
  const cor = corDa(academia);

  const [{ data: modalidades }, { data: turmas }, { data: professores }, { data: eventos }, { data: avisos }, { data: propagandas }, { data: depoimentos }, galeria] =
    await Promise.all([
      supabase.from("modalidades").select("*").eq("academia_id", academia.id).eq("ativa", true).order("ordem"),
      supabase.from("turmas").select("id, nome, publico, modalidade_id, horarios(*)").eq("academia_id", academia.id).eq("ativa", true),
      supabase.from("professores_publicos").select("*").eq("academia_id", academia.id),
      supabase.from("eventos").select("*").eq("academia_id", academia.id).eq("publico", true)
        .gte("inicio", new Date().toISOString()).order("inicio").limit(6),
      supabase.from("avisos").select("*").eq("academia_id", academia.id).eq("publico", true).order("fixado", { ascending: false }).limit(3),
      modulo(academia, "propaganda")
        ? supabase.from("propagandas").select("*").eq("academia_id", academia.id).eq("ativa", true).order("ordem")
        : Promise.resolve({ data: [] as any[] }),
      supabase.from("depoimentos").select("nome, texto, nota").eq("academia_id", academia.id).eq("aprovado", true).order("criado_em", { ascending: false }).limit(6)
        .then((r: any) => (r.error ? { data: [] as any[] } : r)),
      fotosPublicas(academia.id),
    ]);

  const corMod = new Map((modalidades || []).map((m: any) => [m.id, m.cor || cor]));
  const nomeMod = new Map((modalidades || []).map((m: any) => [m.id, m.nome]));
  const grade: Record<number, any[]> = {};
  (turmas || []).forEach((t: any) =>
    (t.horarios || []).forEach((h: any) => {
      (grade[h.dia_semana] ||= []).push({ ...h, turma: t.nome, modalidade_id: t.modalidade_id });
    })
  );
  Object.values(grade).forEach((l) => l.sort((a, b) => txt(a.hora_inicio).localeCompare(txt(b.hora_inicio))));
  const diasComAula = [1, 2, 3, 4, 5, 6, 0].filter((d) => grade[d]?.length);
  const zapAcademia = whatsapp(academia.whatsapp, `Olá! Vi o site da ${academia.nome} e quero saber mais.`);
  const mapa = academia.maps_url || (academia.latitude != null && academia.longitude != null ? `https://www.google.com/maps/search/?api=1&query=${academia.latitude},${academia.longitude}` : "");
  // Cada modalidade: públicos, aulas por semana e professores
  const infoMod = (m: any) => {
    const ts = (turmas || []).filter((t: any) => t.modalidade_id === m.id);
    const publicos = Array.from(new Set(ts.map((t: any) => txt(t.publico).trim()).filter(Boolean)));
    const aulas = ts.reduce((s: number, t: any) => s + (t.horarios || []).length, 0);
    const profs = Array.from(new Set((professores || []).filter((p: any) => p.modalidade_id === m.id).map((p: any) => txt(p.nome).split(" ")[0])));
    return { publicos, aulas, profs };
  };

  return (
    <div style={{ ["--cor" as any]: cor, ...estiloConteudo(academia) } as any} className="min-h-dvh bg-fundo pb-28 text-texto"
      data-modo={modoDoFundo(academia) || academia.tema?.modo || "escuro"} data-fonte={academia.tema?.fonte || "esportiva"}>
      <BarraPiloto slug={academia.slug} />
      {/* Topo */}
      <header className="relative overflow-hidden">
        {academia.capa_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={academia.capa_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />
        )}
        <div className="relative mx-auto max-w-5xl px-5 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <nav className="flex items-center justify-between py-3">
            <Link href="/" className="text-sm text-suave">Todas as academias</Link>
            <Link href="/login" className="btn-sec text-sm">Área do aluno</Link>
          </nav>
          <div className="mt-10 flex items-end gap-5">
            {academia.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={academia.logo_url} alt="" className="h-20 w-20 shrink-0 rounded-2xl bg-white/5 object-contain p-1 sm:h-28 sm:w-28" />
            ) : (
              <div className="titulo flex h-20 w-20 items-center justify-center rounded-2xl text-5xl font-extrabold sm:h-28 sm:w-28" style={{ background: cor }}>
                {academia.nome.slice(0, 1)}
              </div>
            )}
            <div>
              <h1 className="text-5xl font-extrabold sm:text-7xl">{academia.nome}</h1>
              {academia.slogan && <p className="mt-1 text-lg text-suave">{academia.slogan}</p>}
            </div>
          </div>
          <FaixaTopo academia={academia} cor={cor} className="mt-8" />
          {(modalidades || []).length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              {(modalidades || []).map((m: any) => (
                <a key={m.id} href="#modalidades" className="chip" style={{ borderColor: m.cor || cor }}>{m.icone} {m.nome}</a>
              ))}
            </div>
          )}
          {(academia.endereco || academia.cidade) && (
            <p className="mt-4 text-suave">📍 {[academia.endereco, academia.cidade].filter(Boolean).join(" · ")}</p>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            {modulo(academia, "aula_experimental") && <a href="#experimental" className="btn">🥋 Agendar aula experimental</a>}
            {zapAcademia && <a href={zapAcademia} target="_blank" className="btn-sec">💬 WhatsApp</a>}
            {mapa && <a href={mapa} target="_blank" className="btn-sec">🧭 Como chegar</a>}
            {academia.instagram && <a href={`https://instagram.com/${academia.instagram.replace("@", "")}`} target="_blank" className="btn-sec">📸 Instagram</a>}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-14 px-5">
        {/* Propagandas */}
        {(propagandas || []).length > 0 && (
          <section className="-mx-5 flex snap-x gap-4 overflow-x-auto px-5 pb-2">
            {(propagandas || []).map((p: any) => (
              <a key={p.id} href={p.link || "#experimental"} className="relative block w-[85%] shrink-0 snap-start overflow-hidden rounded-2xl sm:w-[48%]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.imagem_url} alt="" className="aspect-[12/5] w-full object-cover" />
                <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/80 to-transparent p-4">
                  <h3 className="text-2xl font-bold">{p.titulo}</h3>
                  {p.texto && <p className="text-sm">{p.texto}</p>}
                </div>
              </a>
            ))}
          </section>
        )}

        {/* Avisos públicos */}
        {(avisos || []).filter((a: any) => !a.expira_em || new Date(a.expira_em) > new Date()).map((a: any) => (
          <div key={a.id} className="rounded-2xl border-l-4 bg-painel p-4" style={{ borderColor: cor }}>
            <p className="font-semibold">{a.titulo}</p>
            {a.texto && <p className="text-sm text-suave">{a.texto}</p>}
          </div>
        ))}

        {/* Sobre */}
        {modulo(academia, "sobre") && academia.sobre && (
          <section>
            <h2 className="text-4xl font-extrabold">Sobre nós</h2>
            <p className="mt-4 max-w-2xl whitespace-pre-line text-lg leading-relaxed text-suave">{academia.sobre}</p>
          </section>
        )}

        {/* Modalidades */}
        {(modalidades || []).length > 0 && (
          <section id="modalidades">
            <h2 className="text-4xl font-extrabold">Modalidades</h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(modalidades || []).map((m: any) => {
                const i = infoMod(m);
                return (
                  <div key={m.id} className="rounded-2xl bg-painel p-4" style={{ borderTop: `4px solid ${m.cor || cor}` }}>
                    <p className="text-2xl font-bold">{m.icone} {m.nome}</p>
                    {m.descricao && <p className="mt-1 text-sm text-suave">{m.descricao}</p>}
                    <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                      {i.publicos.map((p) => <span key={p} className="chip py-0.5">{p}</span>)}
                      {i.aulas > 0 && <span className="chip py-0.5">{i.aulas} aula{i.aulas > 1 ? "s" : ""} por semana</span>}
                    </div>
                    {i.profs.length > 0 && <p className="mt-2 text-sm">Com {i.profs.join(", ")}</p>}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Horários */}
        {diasComAula.length > 0 ? (
        <section id="horarios">
          <h2 className="text-4xl font-extrabold">Horários</h2>
          <div className="-mx-5 mt-5 flex snap-x gap-3 overflow-x-auto px-5 pb-2 lg:grid lg:grid-cols-6 lg:overflow-visible">
            {diasComAula.map((d) => (
              <div key={d} className="w-44 shrink-0 snap-start lg:w-auto">
                <h3 className="mb-2 text-xl font-bold">
                  <span className="lg:hidden">{DIAS[d]}</span><span className="hidden lg:inline">{DIAS_CURTOS[d]}</span>
                </h3>
                <div className="space-y-2">
                  {grade[d].map((h: any) => (
                    <div key={h.id} className="rounded-xl bg-painel p-3" style={{ borderLeft: `4px solid ${corMod.get(h.modalidade_id)}` }}>
                      <p className="numero text-lg font-bold">{hora(h.hora_inicio)}–{hora(h.hora_fim)}</p>
                      <p className="text-sm font-semibold">{nomeMod.get(h.modalidade_id)}</p>
                      <p className="text-xs text-suave">{h.turma}{h.tipo_treino ? ` · ${h.tipo_treino}` : ""}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
        ) : zapAcademia ? (
          <section id="horarios" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-painel p-5">
            <div><h2 className="text-2xl font-bold">Horários</h2><p className="text-suave">A grade está sendo montada. Chame a gente para saber o melhor horário para você.</p></div>
            <a href={zapAcademia} target="_blank" className="btn">Perguntar no WhatsApp</a>
          </section>
        ) : null}

        {/* Professores */}
        {(professores || []).length > 0 && (
          <section>
            <h2 className="text-4xl font-extrabold">Professores</h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {(professores || []).map((p: any) => {
                const link = whatsapp(p.whatsapp_publico, `Olá, professor(a)! Vi o site da ${academia.nome}.`);
                return (
                  <div key={p.membro_id + p.modalidade_id} className="flex items-center gap-4 rounded-2xl bg-painel p-4">
                    <Avatar foto={p.foto_url} nome={p.nome} cor="#111111" grau={0} tamanho={56} />
                    <div className="min-w-0 flex-1">
                      <Link href={`/${slug}/professor/${p.membro_id}`} className="text-lg font-semibold underline-offset-4 hover:underline">{p.nome} ›</Link>
                      <p className="text-sm text-suave">{nomeMod.get(p.modalidade_id)}{p.graduacao ? ` · ${p.graduacao}` : ""}</p>
                      {p.bio && <p className="mt-1 text-sm">{p.bio}</p>}
                    </div>
                    {link && <a href={link} target="_blank" className="btn-sec shrink-0 text-sm" aria-label={`WhatsApp de ${p.nome}`}>WhatsApp</a>}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Galeria (fotos do feed escolhidas pela equipe) */}
        {galeria.length > 0 && (
          <section>
            <h2 className="text-4xl font-extrabold">Galeria</h2>
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {galeria.map((g, i) => (
                <a key={i} href={g.grande} target="_blank" className="group relative block overflow-hidden rounded-xl">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.url} alt={g.legenda || `Foto do treino ${i + 1}`} loading="lazy" className="aspect-square w-full object-cover transition group-hover:scale-105" />
                </a>
              ))}
            </div>
          </section>
        )}

        {/* Depoimentos (aprovados pelo admin) */}
        {(depoimentos || []).length > 0 && (
          <section>
            <h2 className="text-4xl font-extrabold">O que dizem os alunos</h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(depoimentos || []).map((d: any, i: number) => (
                <figure key={i} className="rounded-2xl bg-painel p-4">
                  <p className="text-lg" aria-label={`${d.nota || 5} de 5`}>{"⭐".repeat(Math.max(1, Math.min(5, d.nota || 5)))}</p>
                  <blockquote className="mt-2 leading-relaxed">“{d.texto}”</blockquote>
                  <figcaption className="mt-2 text-sm font-semibold text-suave">— {d.nome}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}

        {/* Eventos */}
        {(eventos || []).length > 0 && (
          <section>
            <h2 className="text-4xl font-extrabold">Próximos eventos</h2>
            <ul className="mt-5 divide-y divide-linha rounded-2xl bg-painel">
              {(eventos || []).map((e: any) => (
                <li key={e.id} className="flex items-center gap-4 p-4">
                  <div className="numero w-16 shrink-0 text-center">
                    <p className="text-3xl font-bold">{new Date(e.inicio).toLocaleDateString("pt-BR", { day: "2-digit", timeZone: "America/Sao_Paulo" })}</p>
                    <p className="text-xs text-suave">{new Date(e.inicio).toLocaleDateString("pt-BR", { month: "short", timeZone: "America/Sao_Paulo" })}</p>
                  </div>
                  <div>
                    <p className="font-semibold">{e.titulo}</p>
                    <p className="text-sm text-suave">{dataHoraBR(e.inicio)}{e.local ? ` · ${e.local}` : ""}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Aula experimental */}
        {modulo(academia, "aula_experimental") && (
          <section id="experimental" className="rounded-3xl bg-painel p-6 sm:p-8">
            <h2 className="text-4xl font-extrabold">Agende sua aula experimental</h2>
            <p className="mt-2 text-suave">A primeira aula é para conhecer. Escolha a modalidade e o professor responde pelo WhatsApp.</p>
            {modulo(academia, "cadastro_online") && <p className="mt-1 text-sm text-suave">Já decidiu treinar? <Link href={`/${slug}/cadastro`} className="underline">Faça seu cadastro de aluno</Link>.</p>}
            <FormExperimental
              academiaId={academia.id}
              modalidades={modalidades || []}
              professores={professores || []}
              turmas={turmas || []}
            />
          </section>
        )}

        {/* Onde estamos */}
        <section>
          <h2 className="text-4xl font-extrabold">Onde estamos</h2>
          <p className="mt-3 text-lg">{academia.endereco}{academia.cidade ? `, ${academia.cidade}` : ""}</p>
          {academia.latitude != null && academia.longitude != null && (
            <iframe
              title="Mapa"
              className="mt-4 h-64 w-full rounded-2xl border border-linha"
              loading="lazy"
              src={`https://www.openstreetmap.org/export/embed.html?bbox=${academia.longitude - 0.006},${academia.latitude - 0.004},${academia.longitude + 0.006},${academia.latitude + 0.004}&layer=mapnik&marker=${academia.latitude},${academia.longitude}`}
            />
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {academia.maps_url && <a className="btn-sec" href={academia.maps_url} target="_blank">Abrir no Google Maps</a>}
            {academia.instagram && <a className="btn-sec" href={`https://instagram.com/${academia.instagram.replace("@", "")}`} target="_blank">Instagram</a>}
            <Link className="btn-sec" href={`/${slug}/resultados`}>🏅 Resultados</Link>
            <Link className="btn-sec" href={`/${slug}/graduacao`}>🎓 Últimas graduações</Link>
          </div>
        </section>
      </main>

      <footer className="mx-auto mt-16 max-w-5xl border-t border-linha px-5 pt-6 text-sm text-suave">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {academia.logo_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={academia.logo_url} alt="" className="h-10 w-10 rounded-lg object-contain" />
            )}
            <div>
              <p className="font-semibold text-texto">{academia.nome}</p>
              {(academia.endereco || academia.cidade) && <p>{[academia.endereco, academia.cidade].filter(Boolean).join(" · ")}</p>}
            </div>
          </div>
          <Link href="/" className="underline">Feito com MA Academias</Link>
        </div>
      </footer>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        "@context": "https://schema.org", "@type": "SportsActivityLocation", name: academia.nome, description: academia.slogan || undefined,
        url: `https://maacademias.vercel.app/${slug}`, image: academia.logo_url || undefined, telephone: academia.whatsapp || undefined,
        address: academia.endereco || academia.cidade ? { "@type": "PostalAddress", streetAddress: academia.endereco || undefined, addressLocality: academia.cidade || undefined, addressCountry: "BR" } : undefined,
        geo: academia.latitude != null && academia.longitude != null ? { "@type": "GeoCoordinates", latitude: academia.latitude, longitude: academia.longitude } : undefined,
        sport: (modalidades || []).map((m: any) => m.nome),
      }) }} />

      <EfeitosTela tipo={(academia.tema?.efeito_temporada && efeitoDaTemporada()) || academia.tema?.efeito || "nenhum"} logo={academia.logo_url} />
      <BotaoWhats numero={academia.whatsapp} acima={modulo(academia, "aula_experimental")} texto={`Olá! Vi o site da ${academia.nome} e quero saber mais.`} rotulo={`Falar com a ${academia.nome}`} />

      {/* Barra fixa no celular */}
      {modulo(academia, "aula_experimental") && <div className="fixed inset-x-0 bottom-0 z-30 border-t border-linha bg-fundo/95 px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-5xl gap-2">

          {modulo(academia, "aula_experimental") && <a href="#experimental" className="btn flex-1">Aula experimental</a>}
        </div>
      </div>}
    </div>
  );
}
