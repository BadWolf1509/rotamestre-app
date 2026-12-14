// Vigia do agendador do banco, sem Deno/rede, testável no Jest.
//
// Desde a Migration 94 o lembrete, o aviso final e a expiração rodam no
// pg_cron. A função SQL `saude_agendador()` devolve uma linha por job com
// problema; aqui só se traduz a resposta em uma lista legível. Lista vazia =
// saudável. Resposta que não é lista não prova saúde: vira problema.

export interface LinhaSaude {
  job: string;
  problema: string;
}

export function problemasDoAgendador(linhas: unknown): string[] {
  if (!Array.isArray(linhas)) return ['saude_agendador: resposta ilegível'];
  return (linhas as LinhaSaude[]).map((l) => `${l.job}: ${l.problema}`);
}
