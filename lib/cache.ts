// Guarda respostas que mudam pouco (modalidades, turmas, equipe) entre uma tela e outra.
// Fica na memória e na sessão do navegador; some sozinho depois do tempo (ttl) ou com limparCache().
type Item = { ate: number; valor: any };
const memoria = new Map<string, Item>();
const emVoo = new Map<string, Promise<any>>();

export async function cacheado<T>(chave: string, ttl: number, buscar: () => Promise<T>): Promise<T> {
  const agora = Date.now();
  const m = memoria.get(chave);
  if (m && m.ate > agora) return m.valor as T;
  if (typeof window !== "undefined") {
    try {
      const s = sessionStorage.getItem("ma_c:" + chave);
      if (s) { const it = JSON.parse(s) as Item; if (it.ate > agora) { memoria.set(chave, it); return it.valor as T; } }
    } catch { /* */ }
  }
  // duas telas pedindo a mesma coisa ao mesmo tempo: uma consulta só
  if (emVoo.has(chave)) return emVoo.get(chave) as Promise<T>;
  const p = buscar().then((valor) => {
    const it = { ate: Date.now() + ttl, valor };
    memoria.set(chave, it);
    try { sessionStorage.setItem("ma_c:" + chave, JSON.stringify(it)); } catch { /* */ }
    return valor;
  }).finally(() => emVoo.delete(chave));
  emVoo.set(chave, p);
  return p;
}

// Depois de salvar algo, apaga o que estava guardado (ex.: limparCache("faixas:"))
export function limparCache(prefixo = "") {
  for (const k of Array.from(memoria.keys())) if (k.startsWith(prefixo)) memoria.delete(k);
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith("ma_c:" + prefixo)) sessionStorage.removeItem(k);
    }
  } catch { /* */ }
}
