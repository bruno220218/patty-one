import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { assinar, limpa } from "./drive.functions";

/**
 * Upload ticket for a photo sent from the team's link (no login): the database checks the link
 * and that the service is on it, and gives the service's folder name; the photo goes to
 * Patty One › Programação › <service> › Fotos da equipe.
 */
export const prepararUploadDriveLink = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        token: z.string().regex(/^[0-9a-f]{40,128}$/),
        servicoId: z.string().uuid(),
        nome: z.string().trim().min(1).max(200),
        mime: z.string().max(100),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const url = process.env["APPS_SCRIPT_URL"];
    const segredo = process.env["APPS_SCRIPT_SECRET"];
    const supabaseUrl = process.env["SUPABASE_URL"];
    const chave = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !segredo || !supabaseUrl || !chave) {
      throw new Error("O envio de fotos ainda não foi configurado.");
    }
    const db = createClient(supabaseUrl, chave, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: pasta, error } = await db.rpc("link_programacao_pasta", {
      _token: data.token,
      _servico: data.servicoId,
    });
    if (error || typeof pasta !== "string") {
      throw new Error(error?.message ?? "Este link não vale mais. Peça um novo ao PCP.");
    }
    const payload = JSON.stringify({
      exp: Date.now() + 15 * 60_000,
      pasta: ["Patty One", "Programação", limpa(pasta), "Fotos da equipe"],
      nome: limpa(data.nome) || "foto",
      mime: data.mime,
      autor: "Link da equipe",
    });
    return { url, payload, assinatura: await assinar(segredo, payload) };
  });
