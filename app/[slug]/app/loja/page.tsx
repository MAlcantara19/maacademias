"use client";
import { useState } from "react";
import { useCtx } from "@/lib/contexto";
import { liberado } from "@/lib/planos";
import { Vazio } from "@/components/Vazio";
import { LOJA_PADRAO, PreviaLoja } from "@/components/PreviaLoja";

// Lojinha (protótipo): o aluno escolhe o que procura, novo ou usado.
// Novo → abre a loja parceira (link definido pelo master). Usado → conversa no WhatsApp da academia
// (o “desapego” do tatame: kimono que ficou pequeno, luva pouco usada…).
const CATEGORIAS = [
  { id: "kimono", nome: "Kimono", icone: "🥋", dica: "Judô, jiu-jitsu, karatê… informe o tamanho (A1, A2, M3…)" },
  { id: "rash", nome: "Rash guard", icone: "👕", dica: "Manga curta ou longa, para o no-gi" },
  { id: "luvas", nome: "Luvas", icone: "🥊", dica: "Boxe, muay thai, MMA: 10, 12, 14 oz…" },
  { id: "faixa", nome: "Faixa", icone: "🎗️", dica: "Para a graduação ou reposição" },
  { id: "short", nome: "Shorts e bermudas", icone: "🩳", dica: "Fight shorts, bermuda de treino" },
  { id: "protecao", nome: "Proteções", icone: "🛡️", dica: "Protetor bucal, caneleira, coquilha, bandagem" },
  { id: "bolsa", nome: "Bolsas e mochilas", icone: "🎒", dica: "Para levar o kimono molhado sem drama" },
  { id: "acessorio", nome: "Acessórios", icone: "🧴", dica: "Garrafinha, chinelo, toalha, patch" },
];

const soDigitos = (s?: string | null) => String(s || "").replace(/\D/g, "");

export default function Loja() {
  const ctx = useCtx();
  const [tipo, setTipo] = useState<"novo" | "usado">("novo");
  const [quero, setQuero] = useState<"comprar" | "vender">("comprar");
  const a = ctx.academia;
  const url: string = a.loja_url || LOJA_PADRAO;
  const whats = soDigitos(a.whatsapp);
  const numero = whats ? (whats.startsWith("55") ? whats : `55${whats}`) : "";

  if (!liberado(a, "loja") || a.modulos?.loja === false) {
    return <Vazio icone="🛍️" titulo="Lojinha desligada" texto="A lojinha é um recurso em teste. Fale com o suporte do MA Academias para ligar na sua academia." />;
  }

  function linkUsado(cat: (typeof CATEGORIAS)[number]) {
    const txt = quero === "comprar"
      ? `Oi! Sou da ${a.nome} e procuro ${cat.nome.toLowerCase()} USADO. Alguém da academia está vendendo? Tamanho/modelo: `
      : `Oi! Sou da ${a.nome} e quero vender ${cat.nome.toLowerCase()} USADO. Estado, tamanho e preço: `;
    return numero ? `https://wa.me/${numero}?text=${encodeURIComponent(txt)}` : `https://wa.me/?text=${encodeURIComponent(txt)}`;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-4xl font-extrabold">🛍️ Lojinha</h1>
        <p className="text-suave">Equipamento novo na loja parceira, ou o desapego do tatame com o pessoal da academia.</p>
      </div>

      <div className="inline-flex rounded-2xl bg-painel2 p-1" role="tablist" aria-label="Novo ou usado">
        {(["novo", "usado"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tipo === t} onClick={() => setTipo(t)}
            className="rounded-xl px-5 py-2 font-semibold transition" style={tipo === t ? { background: "var(--cor)", color: "#fff" } : undefined}>
            {t === "novo" ? "✨ Novos" : "♻️ Usados"}
          </button>
        ))}
      </div>

      {tipo === "usado" && (
        <div className="space-y-2 rounded-2xl bg-painel p-4">
          <p className="text-sm">O kimono ficou pequeno? A luva quase não foi usada? Combine com o pessoal da academia pelo WhatsApp{numero ? "" : " (a academia ainda não cadastrou o WhatsApp dela; a mensagem abre para você escolher o contato)"}.</p>
          <div className="flex flex-wrap gap-2">
            {(["comprar", "vender"] as const).map((q) => (
              <button key={q} className="chip py-2" onClick={() => setQuero(q)} style={quero === q ? { background: "var(--cor)", borderColor: "var(--cor)", color: "#fff" } : {}}>
                {q === "comprar" ? "🛒 Quero comprar" : "💸 Quero vender"}
              </button>
            ))}
          </div>
        </div>
      )}

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {CATEGORIAS.map((c) => (
          <li key={c.id}>
            <a href={tipo === "novo" ? url : linkUsado(c)} target="_blank" rel="noopener noreferrer"
              className="flex h-full flex-col gap-1 rounded-2xl bg-painel p-4 transition hover:-translate-y-0.5 hover:shadow-lg">
              <span className="text-4xl" aria-hidden>{c.icone}</span>
              <b className="leading-tight">{tipo === "novo" ? "Quero" : quero === "comprar" ? "Procuro" : "Vendo"} {c.nome.toLowerCase()}{tipo === "usado" ? " usado" : ""}</b>
              <span className="text-xs text-suave">{c.dica}</span>
              <span className="mt-auto pt-2 text-xs font-semibold" style={{ color: "var(--cor)" }}>{tipo === "novo" ? "Ver na loja ↗" : "Chamar no WhatsApp ↗"}</span>
            </a>
          </li>
        ))}
      </ul>

      {tipo === "novo" && (
        <section className="space-y-2">
          <h2 className="text-xl font-bold">Loja parceira</h2>
          <PreviaLoja url={url} altura={380} />
          <p className="text-xs text-suave">Você sai do app para comprar. Pagamento e entrega são combinados com a loja.</p>
        </section>
      )}
      {ctx.admin && <p className="text-center text-xs text-suave">🔧 Protótipo. O link da loja é ajustado pelo suporte do MA Academias (painel master).</p>}
    </div>
  );
}
