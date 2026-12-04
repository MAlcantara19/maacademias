// Horários de aula: horas "redondas" prontas, público da turma, locais com Google Maps
// e as próximas aulas respeitando "vale a partir de" (turma que só começa em janeiro).
import { addDias, hojeISO } from "@/lib/util";

// 05:00, 05:30 … 23:00 (aula quase sempre começa em hora cheia ou meia hora)
export const HORAS_PRONTAS = Array.from({ length: 37 }, (_, i) => {
  const m = 300 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${m % 60 ? "30" : "00"}`;
});

// "10" → 10:00 · "10h" → 10:00 · "10h30", "1030", "10:30", "10.30" → 10:30 · "7" → 07:00
export function normalizarHora(s: string): string {
  const t = String(s || "").trim().toLowerCase().replace(/\s/g, "");
  if (!t) return "";
  let h: number, m = 0;
  const comSep = t.match(/^(\d{1,2})[h:.](\d{0,2})h?$/);
  if (comSep) { h = Number(comSep[1]); m = comSep[2] ? Number(comSep[2].padEnd(2, "0")) : 0; }
  else if (/^\d{1,2}$/.test(t)) h = Number(t);
  else if (/^\d{3,4}$/.test(t)) { h = Number(t.slice(0, -2)); m = Number(t.slice(-2)); }
  else return "";
  if (h > 23 || m > 59) return "";
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function somarMinutos(hhmm: string, min: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + min);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
export function duracaoMin(ini: string, fim: string) {
  const a = ini.split(":").map(Number), b = fim.split(":").map(Number);
  return b[0] * 60 + b[1] - (a[0] * 60 + a[1]);
}

// Sugestões para o "público" da turma (dá para escrever outro)
export const PUBLICOS = ["Kids", "Kids iniciante", "Juvenil", "Adulto", "Adulto iniciante", "Feminino", "Adulto feminino", "Kids e juvenil", "Juvenil e adulto",
  "Master (30+)", "Competição", "Avançado", "Todas as idades"];

// ---------- Locais ----------
export type Local = { nome: string; maps?: string | null; endereco?: string | null };

export function locaisDa(academia: any): Local[] {
  const l = Array.isArray(academia?.locais) ? academia.locais.filter((x: any) => x?.nome) : [];
  if (l.length) return l;
  // sem locais cadastrados: o endereço da academia vira o local padrão
  return academia?.endereco || academia?.maps_url ? [{ nome: academia.nome, maps: academia.maps_url || null, endereco: [academia.endereco, academia.cidade].filter(Boolean).join(", ") }] : [];
}

// link do Google Maps para o local do horário (ou da academia, se o horário não tiver local)
export function linkMaps(academia: any, nomeLocal?: string | null): string | null {
  const locais = locaisDa(academia);
  const l = nomeLocal ? locais.find((x) => x.nome.trim().toLowerCase() === nomeLocal.trim().toLowerCase()) : locais[0];
  if (l?.maps && /^https?:\/\//i.test(l.maps)) return l.maps;
  const busca = l?.endereco || (nomeLocal ? `${nomeLocal} ${academia?.cidade || ""}` : [academia?.endereco, academia?.cidade].filter(Boolean).join(", "));
  return busca?.trim() ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(busca.trim())}` : null;
}

// ---------- Próximas aulas ----------
// Respeita vale_de / vale_ate do horário: uma turma que começa em janeiro mostra "Seg 05/01".
export function proximasAulas(horarios: any[], dias = 120): any[] {
  const hoje = hojeISO();
  const agora = new Date().toLocaleTimeString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const lista: any[] = [];
  for (const h of horarios || []) {
    for (let k = 0; k < dias; k++) {
      const dia = addDias(hoje, k);
      if (new Date(dia + "T12:00:00").getDay() !== h.dia_semana) continue;
      if (h.vale_de && dia < String(h.vale_de).slice(0, 10)) continue;
      if (h.vale_ate && dia > String(h.vale_ate).slice(0, 10)) break;
      if (dia === hoje && String(h.hora_fim) <= agora) continue;
      lista.push({ ...h, dia });
      if (lista.filter((x) => x.id === h.id).length >= 3) break; // 3 próximas de cada horário bastam
    }
  }
  return lista.sort((a, b) => (a.dia + a.hora_inicio).localeCompare(b.dia + b.hora_inicio));
}

export const turmaNova = (t: any) => !!t?.nova_ate && String(t.nova_ate).slice(0, 10) >= hojeISO();
