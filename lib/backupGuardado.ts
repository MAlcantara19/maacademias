// Backup automático guardado no Supabase (espaço "backups", que só o servidor acessa).
// Toda semana uma planilha por academia; ficam as 8 mais recentes.
import { montarBackup } from "@/lib/backupPlanilha";

export const MANTER = 8;
const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export async function guardarBackup(admin: any, academia: { id: string; nome: string }) {
  const buf = await montarBackup(admin, academia.id);
  const caminho = `${academia.id}/backup-${hoje()}.xlsx`;
  const up = await admin.storage.from("backups").upload(caminho, Buffer.from(buf), {
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", upsert: true,
  });
  if (up.error) throw new Error(up.error.message);
  // apaga os mais antigos
  const { data: lista } = await admin.storage.from("backups").list(academia.id, { limit: 100, sortBy: { column: "name", order: "desc" } });
  const velhos = (lista || []).slice(MANTER).map((f: any) => `${academia.id}/${f.name}`);
  if (velhos.length) await admin.storage.from("backups").remove(velhos);
  return { academia: academia.nome, guardado: caminho };
}

export async function listarBackups(admin: any, academiaId: string) {
  const { data: lista } = await admin.storage.from("backups").list(academiaId, { limit: MANTER + 2, sortBy: { column: "name", order: "desc" } });
  const arqs = (lista || []).filter((f: any) => f.name.endsWith(".xlsx"));
  if (!arqs.length) return [];
  const { data } = await admin.storage.from("backups").createSignedUrls(arqs.map((f: any) => `${academiaId}/${f.name}`), 3600);
  return arqs.map((f: any, i: number) => ({ nome: f.name, data: f.name.replace(/^backup-|\.xlsx$/g, ""), tamanho: f.metadata?.size || 0, url: data?.[i]?.signedUrl || null }));
}
