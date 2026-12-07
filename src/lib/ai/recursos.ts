/**
 * On/off switch of the Orquestrador and its helpers (Assistente do PCP, "Dados para a skill"
 * buttons). Turned off on 2026-12-07 at the user's request "até segunda ordem": nothing was
 * deleted, the code, tables and history stay. Set to true to bring everything back.
 */
export const ORQUESTRADOR_ATIVO = false;

export const MENSAGEM_DESATIVADO = "O Orquestrador e os assistentes estão desativados no momento.";

/** Answer of the AI endpoints while the switch is off. */
export function respostaDesativado(): Response {
  return Response.json({ error: MENSAGEM_DESATIVADO }, { status: 503 });
}
