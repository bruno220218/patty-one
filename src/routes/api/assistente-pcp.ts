import { createFileRoute } from "@tanstack/react-router";
import { handleAssistentePcp } from "@/lib/ai/assistente-pcp.server";
import { ORQUESTRADOR_ATIVO, respostaDesativado } from "@/lib/ai/recursos";

export const Route = createFileRoute("/api/assistente-pcp")({
  server: {
    handlers: {
      POST: ({ request }) =>
        ORQUESTRADOR_ATIVO ? handleAssistentePcp(request) : respostaDesativado(),
    },
  },
});
