"use client";
import { useState } from "react";
import { linhaLogin } from "@/lib/loginWhats";

// dono: mensagem de "sua academia foi criada" (o master manda para o dono)
export type Acesso = { nome: string; telefone?: string | null; academia: string; email?: string; senha?: string; convite?: string; erro?: string; dono?: boolean };

// Gera (ou reaproveita) o convite por link de quem ainda não tem login
export async function gerarConvite(sb: any, perfilId: string, academiaId: string): Promise<{ codigo?: string; erro?: string }> {
  const { data, error } = await sb.rpc("criar_convite", { p_perfil: perfilId, p_academia: academiaId });
  if (error) return { erro: error.message.includes("criar_convite") ? "Rode o ATUALIZAR-33.sql para usar o convite por link." : error.message };
  return { codigo: data as string };
}

export function textoDoAcesso(x: Acesso, origem: string) {
  const primeiro = (x.nome || "").split(" ")[0];
  const linhas = x.dono
    ? [`Olá, ${primeiro}! A *${x.academia}* foi criada no app MA Academias. 🥋🎉`, ""]
    : [`Olá, ${primeiro}! Você foi cadastrado(a) no app da ${x.academia}. 🥋`, ""];
  if (x.email && x.senha) {
    linhas.push(x.dono ? "Para entrar:" : "Seu acesso:", `🌐 ${origem}/login`, linhaLogin(x.email), `🔑 Senha: ${x.senha}`, "");
    linhas.push("Depois de entrar, se quiser, troque a senha e ligue o login com o Google em *Minha conta* (é só um toque nas próximas vezes).", "");
  }
  if (x.convite) {
    linhas.push(x.email && x.senha ? "Prefere entrar com a sua conta do Google? Use este link:" : "👉 Ative seu acesso por este link (dá para entrar com a sua conta do Google):",
      `${origem}/convite/${x.convite}`, "");
  }
  if (x.dono) {
    linhas.push("📲 Dica: no celular, abra o link e toque em “Instalar app” (ou “Adicionar à tela inicial”).", "",
      "Agora vamos personalizar juntos: logo, cores, turmas, horários e alunos. Quando entrar, me chama aqui que eu te ajudo! 💪");
  } else {
    linhas.push("Qualquer dúvida, me chama!");
  }
  return linhas.join("\n");
}

// Quadro com a mensagem pronta para copiar ou mandar no WhatsApp
export function AcessoPronto({ acesso, onFechar }: { acesso: Acesso; onFechar: () => void }) {
  const [copiado, setCopiado] = useState(false);
  const origem = typeof window !== "undefined" ? window.location.origin : "";
  const texto = textoDoAcesso(acesso, origem);
  const tel = String(acesso.telefone || "").replace(/\D/g, "");
  const zap = `https://wa.me/${tel.length >= 10 ? (tel.length <= 11 ? "55" + tel : tel) : ""}?text=${encodeURIComponent(texto)}`;
  return (
    <section className="space-y-3 rounded-2xl border-2 p-4" style={{ borderColor: "var(--color-ok)" }} role="status">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-lg font-bold">✅ {acesso.dono ? `${acesso.academia} criada` : `${acesso.nome} cadastrado(a)`}</p>
          <p className="text-sm text-suave">Mande a mensagem abaixo{acesso.dono ? ` para ${acesso.nome.split(" ")[0] || "o dono"}` : ""}. {acesso.convite && !acesso.senha ? "Pelo link a pessoa confirma que é ela e entra com o Google ou cria e-mail e senha." : ""}</p>
        </div>
        <button className="btn-sec shrink-0 px-3 py-1 text-sm" onClick={onFechar} aria-label="Fechar">✕</button>
      </div>
      <pre className="whitespace-pre-wrap rounded-xl bg-painel2 p-3 text-sm">{texto}</pre>
      {acesso.erro && <p className="text-sm text-alerta">{acesso.erro}</p>}
      <div className="flex flex-wrap gap-2">
        <a className="btn" target="_blank" href={zap}>💬 Mandar no WhatsApp</a>
        <button className="btn-sec" onClick={() => navigator.clipboard.writeText(texto).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 2000); })}>{copiado ? "✓ Copiado" : "📋 Copiar mensagem"}</button>
      </div>
      {!tel && <p className="text-xs text-suave">Sem WhatsApp no cadastro: o WhatsApp abre para você escolher o contato.</p>}
    </section>
  );
}
