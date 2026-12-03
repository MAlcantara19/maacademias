// Contas do piloto para o login de teste local (/dev e /api/dev/entrar).
// Só e-mails @example.com: não são pessoas de verdade.
export const CONTAS_DEV: Record<string, { email: string; rotulo: string }> = {
  admin: { email: "admin.piloto@example.com", rotulo: "Admin (também professor)" },
  dona: { email: "dona.piloto@example.com", rotulo: "Dona (só admin)" },
  professor: { email: "prof.piloto@example.com", rotulo: "Professor de jiu-jitsu" },
  judo: { email: "prof.judo.piloto@example.com", rotulo: "Professor de judô" },
  aluno: { email: "aluno.piloto@example.com", rotulo: "Aluno (jiu-jitsu)" },
  aluno_judo: { email: "judo.piloto@example.com", rotulo: "Aluno de judô" },
  responsavel: { email: "responsavel.piloto@example.com", rotulo: "Responsável (2 crianças)" },
};
