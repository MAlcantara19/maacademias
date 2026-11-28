// Cores do app de cada academia (Personalizar academia → Visual).
// Guardadas em academias.tema.cores_app = { fundo, menu, botao } (cada uma opcional).
// Vazio = o padrão (índigo escuro, ou o claro). Os textos se ajustam sozinhos ao fundo escolhido.

export type CoresApp = { fundo?: string; menu?: string; botao?: string };

export const PALETAS: { id: string; nome: string; cores: CoresApp }[] = [
  { id: "padrao", nome: "Índigo (padrão)", cores: {} },
  { id: "preto", nome: "Preto", cores: { fundo: "#0b0b0e", menu: "#151519" } },
  { id: "grafite", nome: "Grafite", cores: { fundo: "#1b1e23", menu: "#23272e" } },
  { id: "marinho", nome: "Azul-marinho", cores: { fundo: "#0a1a31", menu: "#0f2546" } },
  { id: "mata", nome: "Verde-mata", cores: { fundo: "#0e1d16", menu: "#14291f" } },
  { id: "vinho", nome: "Vinho", cores: { fundo: "#1e0d13", menu: "#2a121b" } },
  { id: "branco", nome: "Branco", cores: { fundo: "#f5f6f8", menu: "#ffffff" } },
  { id: "areia", nome: "Areia", cores: { fundo: "#f4efe6", menu: "#fffaf2" } },
];

const valido = (c?: string | null) => !!c && /^#[0-9a-f]{6}$/i.test(c);

export function luminancia(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const escura = (hex: string) => luminancia(hex) < 0.35;
export const textoSobre = (hex: string) => (luminancia(hex) > 0.45 ? "#111318" : "#ffffff");
const mix = (a: string, pa: number, b: string) => `color-mix(in srgb, ${a} ${pa}%, ${b})`;

// Variáveis de cor de uma superfície (fundo do conteúdo ou do menu), a partir da cor base
function superficie(base: string, ehMenu: boolean): Record<string, string> {
  const esc = escura(base);
  const texto = esc ? "#eef1fa" : "#151a23";
  const contra = esc ? "#ffffff" : "#000000";
  return {
    ...(ehMenu ? { "--color-painel": base } : {
      "--color-fundo": base,
      "--color-painel": esc ? mix(base, 90, "#ffffff") : mix(base, 30, "#ffffff"),
    }),
    "--color-painel2": mix(base, esc ? 84 : 93, contra),
    "--color-linha": mix(base, esc ? 74 : 86, contra),
    "--color-texto": texto,
    "--color-suave": mix(texto, 62, base),
    colorScheme: esc ? "dark" : "light",
  };
}

export function coresDa(academia: any): CoresApp {
  const c = academia?.tema?.cores_app || {};
  return { fundo: valido(c.fundo) ? c.fundo : undefined, menu: valido(c.menu) ? c.menu : undefined, botao: valido(c.botao) ? c.botao : undefined };
}

// Estilo da casca inteira (fundo do conteúdo e botões). `ignorarFundo`: a pessoa escolheu claro/escuro no aparelho.
export function estiloConteudo(academia: any, ignorarFundo = false): Record<string, string> {
  const c = coresDa(academia);
  const s: Record<string, string> = {};
  if (c.fundo && !ignorarFundo) Object.assign(s, superficie(c.fundo, false), { background: c.fundo, color: escura(c.fundo) ? "#eef1fa" : "#151a23" });
  if (c.botao) { s["--cor-botao"] = c.botao; s["--cor-botao-texto"] = textoSobre(c.botao); }
  return s;
}
// Modo (claro/escuro) que combina com o fundo escolhido
export function modoDoFundo(academia: any): "claro" | "escuro" | null {
  const f = coresDa(academia).fundo;
  return f ? (escura(f) ? "escuro" : "claro") : null;
}
// Estilo do menu (lateral e barra de baixo)
export function estiloMenu(academia: any, ignorar = false): Record<string, string> {
  const m = coresDa(academia).menu;
  return m && !ignorar ? superficie(m, true) : {};
}
