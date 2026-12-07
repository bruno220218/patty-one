import { createFileRoute, redirect } from "@tanstack/react-router";
import { hojeISO } from "@/lib/data";

/** The former "Programação Produção" page now lives in Programação de serviços (old links still work). */
export const Route = createFileRoute("/_authenticated/planejamento/programacao")({
  beforeLoad: ({ search }) => {
    const data = (search as Record<string, unknown>)["data"];
    throw redirect({
      to: "/planejamento/quadro",
      search: {
        data: typeof data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : hojeISO(),
        setor: "",
        modo: (search as Record<string, unknown>)["aba"] === "resumo" ? "resumo" : "equipes",
      },
    });
  },
});
