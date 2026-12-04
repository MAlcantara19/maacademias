"use client";
import { useRef, useState } from "react";
import { UFS, cepsDaRua, enderecoDoCep, mascaraCep, soDigitosCep, type CepAchado, type Endereco } from "@/lib/cep";

// Endereço com o mínimo de digitação: o CEP preenche rua, bairro, cidade e UF e leva o cursor
// para o número. Sem CEP: escolhe UF, cidade e rua e o app descobre o CEP.
export function CamposEndereco({ valor, onMuda }: { valor: Endereco; onMuda: (patch: Endereco) => void }) {
  const e = valor || {};
  const numero = useRef<HTMLInputElement>(null);
  const rua = useRef<HTMLInputElement>(null);
  const ultimo = useRef("");
  const [estado, setEstado] = useState<"" | "buscando" | "achou" | "cidade" | "nao" | "erro">("");
  const [achados, setAchados] = useState<CepAchado[] | null>(null);
  const [procurando, setProcurando] = useState(false);

  async function porCep(v: string) {
    const d = soDigitosCep(v);
    onMuda({ cep: d });
    if (d.length !== 8) { ultimo.current = ""; if (estado !== "buscando") setEstado(""); return; }
    if (d === ultimo.current) return;
    ultimo.current = d;
    setEstado("buscando"); setAchados(null);
    try {
      const r = await enderecoDoCep(d);
      if (!r) { setEstado("nao"); return; }
      // CEP geral da cidade (cidade pequena): vem só cidade e UF, a rua fica como estava
      const soCidade = !r.rua;
      onMuda({ ...r, rua: r.rua || e.rua || "", bairro: r.bairro || e.bairro || "" });
      setEstado(soCidade ? "cidade" : "achou");
      setTimeout(() => (soCidade ? rua : numero).current?.focus(), 50);
    } catch { setEstado("erro"); ultimo.current = ""; }
  }

  async function descobrirCep() {
    setProcurando(true);
    try { setAchados(await cepsDaRua(e.uf || "", e.cidade || "", e.rua || "")); } catch { setAchados([]); }
    setProcurando(false);
  }

  const podeProcurar = !soDigitosCep(e.cep) && !!e.uf && (e.cidade || "").trim().length >= 3 && (e.rua || "").trim().length >= 3;
  const AVISO: Record<string, string> = {
    buscando: "🔎 Buscando o endereço…",
    achou: "✅ Endereço preenchido pelo CEP. Só falta o número.",
    cidade: "📮 Esse é o CEP geral da cidade: escreva a rua e o bairro.",
    nao: "CEP não encontrado. Confira os números ou preencha à mão.",
    erro: "Sem conexão para buscar o CEP agora. Preencha à mão.",
  };

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-6 gap-2">
        <input className="campo col-span-3 sm:col-span-2" inputMode="numeric" placeholder="CEP" aria-label="CEP" autoComplete="postal-code"
          value={mascaraCep(e.cep)} onChange={(x) => porCep(x.target.value)} />
        <input ref={rua} className="campo col-span-6 sm:col-span-4" placeholder="Rua" aria-label="Rua" autoComplete="address-line1" value={e.rua || ""} onChange={(x) => onMuda({ rua: x.target.value })} />
        <input ref={numero} className="campo col-span-2" placeholder="Número" aria-label="Número" inputMode="numeric" value={e.numero || ""} onChange={(x) => onMuda({ numero: x.target.value })} />
        <input className="campo col-span-4" placeholder="Complemento (apto, bloco…)" aria-label="Complemento" autoComplete="address-line2" value={e.complemento || ""} onChange={(x) => onMuda({ complemento: x.target.value })} />
        <input className="campo col-span-6 sm:col-span-2" placeholder="Bairro" aria-label="Bairro" value={e.bairro || ""} onChange={(x) => onMuda({ bairro: x.target.value })} />
        <input className="campo col-span-4 sm:col-span-3" placeholder="Cidade" aria-label="Cidade" autoComplete="address-level2" value={e.cidade || ""} onChange={(x) => onMuda({ cidade: x.target.value })} />
        <select className="campo col-span-2 sm:col-span-1" aria-label="UF" value={e.uf || ""} onChange={(x) => onMuda({ uf: x.target.value })}><option value="">UF</option>{UFS.map((u) => <option key={u}>{u}</option>)}</select>
      </div>
      {estado && <p className={`text-xs ${estado === "nao" || estado === "erro" ? "text-alerta" : "text-suave"}`} role="status">{AVISO[estado]}</p>}
      {!soDigitosCep(e.cep) && !achados && (
        podeProcurar
          ? <button type="button" className="btn-sec text-sm" onClick={descobrirCep} disabled={procurando}>{procurando ? "Procurando…" : "🔎 Não sei o CEP: descobrir pela rua"}</button>
          : <p className="text-xs text-suave">Digite o CEP e o resto se preenche. Não sabe o CEP? Escolha a UF, a cidade e a rua que o app descobre.</p>
      )}
      {achados && (
        <div className="space-y-1 rounded-xl bg-painel2 p-2">
          {achados.length ? <p className="text-xs text-suave">Toque no seu:</p> : <p className="text-xs text-suave">Nada encontrado. Confira a cidade e o nome da rua (sem “Rua”, “Av.”).</p>}
          {achados.map((a) => (
            <button key={a.cep + a.trecho} type="button" className="block w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-painel"
              onClick={() => { onMuda({ cep: a.cep, rua: a.rua, bairro: a.bairro, cidade: a.cidade, uf: a.uf }); ultimo.current = a.cep; setAchados(null); setEstado("achou"); setTimeout(() => numero.current?.focus(), 50); }}>
              <b className="numero">{mascaraCep(a.cep)}</b> · {a.rua}{a.trecho ? ` (${a.trecho})` : ""} · {a.bairro}
            </button>
          ))}
          <button type="button" className="text-xs underline" onClick={() => setAchados(null)}>fechar</button>
        </div>
      )}
    </div>
  );
}
