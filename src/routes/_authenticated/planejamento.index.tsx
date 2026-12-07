import { createFileRoute, redirect } from "@tanstack/react-router";
import { hojeISO } from "@/lib/data";

/** The former "Cronograma" page now lives in Programação de serviços (old links still work). */
export const Route = createFileRoute("/_authenticated/planejamento/")({
  beforeLoad: ({ search }) => {
    const data = (search as Record<string, unknown>)["data"];
    throw redirect({
      to: "/planejamento/quadro",
      search: {
        data: typeof data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : hojeISO(),
        setor: "",
        modo: "equipes",
      },
    });
  },
});
