import { createFileRoute } from "@tanstack/react-router";
import { handleOrquestrador } from "@/lib/ai/orquestrador.server";
import { ORQUESTRADOR_ATIVO, respostaDesativado } from "@/lib/ai/recursos";

export const Route = createFileRoute("/api/orquestrador")({
  server: {
    handlers: {
      POST: ({ request }) =>
        ORQUESTRADOR_ATIVO ? handleOrquestrador(request) : respostaDesativado(),
    },
  },
});
