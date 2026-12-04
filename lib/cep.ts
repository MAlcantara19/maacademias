// Endereço pelo CEP (e o CEP pelo endereço). ViaCEP primeiro; BrasilAPI de reserva.
export type Endereco = { cep?: string; rua?: string; numero?: string; complemento?: string; bairro?: string; cidade?: string; uf?: string };

export const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");

export const soDigitosCep = (v?: string) => String(v || "").replace(/\D/g, "").slice(0, 8);
export const mascaraCep = (v?: string) => {
  const d = soDigitosCep(v);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

async function comPrazo(url: string, ms = 6000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { signal: c.signal }); } finally { clearTimeout(t); }
}

// null = CEP não existe; lança erro se não deu para consultar (sem internet)
export async function enderecoDoCep(cep: string): Promise<Endereco | null> {
  const d = soDigitosCep(cep);
  if (d.length !== 8) return null;
  let falhou = false;
  try {
    const r = await comPrazo(`https://viacep.com.br/ws/${d}/json/`);
    if (r.ok) {
      const j = await r.json();
      if (!j.erro) return { cep: d, rua: j.logradouro || "", bairro: j.bairro || "", cidade: j.localidade || "", uf: j.uf || "" };
    } else falhou = true;
  } catch { falhou = true; }
  try {
    const r = await comPrazo(`https://brasilapi.com.br/api/cep/v1/${d}`);
    if (r.ok) {
      const j = await r.json();
      return { cep: d, rua: j.street || "", bairro: j.neighborhood || "", cidade: j.city || "", uf: j.state || "" };
    }
    if (r.status !== 404) falhou = true;
  } catch { falhou = true; }
  if (falhou) throw new Error("sem conexão");
  return null;
}

export type CepAchado = { cep: string; rua: string; bairro: string; cidade: string; uf: string; trecho: string };

// "Não sei o CEP": procura pela rua dentro da cidade (precisa de UF, cidade e 3 letras da rua)
export async function cepsDaRua(uf: string, cidade: string, rua: string): Promise<CepAchado[]> {
  if (!uf || cidade.trim().length < 3 || rua.trim().length < 3) return [];
  const r = await comPrazo(`https://viacep.com.br/ws/${encodeURIComponent(uf)}/${encodeURIComponent(cidade.trim())}/${encodeURIComponent(rua.trim())}/json/`, 8000);
  if (!r.ok) return [];
  const j = await r.json();
  if (!Array.isArray(j)) return [];
  return j.slice(0, 12).map((x: any) => ({ cep: soDigitosCep(x.cep), rua: x.logradouro || "", bairro: x.bairro || "", cidade: x.localidade || "", uf: x.uf || "", trecho: x.complemento || "" }));
}

export const enderecoEmTexto = (e: Endereco) =>
  [e.rua && `${e.rua}${e.numero ? `, ${e.numero}` : ""}`, e.complemento, e.bairro, e.cidade && `${e.cidade}${e.uf ? `/${e.uf}` : ""}`, e.cep && `CEP ${mascaraCep(e.cep)}`].filter(Boolean).join(" - ");
