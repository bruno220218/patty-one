import { useState } from "react";
import { toast } from "sonner";
import { ConfirmacaoConflitos } from "@/components/app/operacao-ui";
import { useDataAction } from "@/hooks/use-data";
import {
  abreviarNome,
  alocacaoDaLinha,
  detectarConflitos,
  operacaoRepository,
  type LinhaProgramacao,
  type Recursos,
} from "@/lib/data";

type Pendente = {
  linhas: LinhaProgramacao[];
  posicao: Posicao;
  sucesso: string;
  mensagens: string[];
  resolver: (ok: boolean) => void;
};

/** One position for every row, or one per row's date. */
type Posicao = number | ((data: string) => number);

/**
 * Saves one service (or the same service on several days) (new, or moved with the same id) after checking whether its people or
 * vehicle are already on another service that day: that is only a warning, confirmed in a
 * dialog (render `dialogo`). `salvar` resolves true when saved.
 */
export function useSalvarServicoVerificado(recursos: Recursos) {
  const run = useDataAction();
  const [ocupado, setOcupado] = useState(false);
  const [pendente, setPendente] = useState<Pendente | null>(null);

  async function gravar(linhas: LinhaProgramacao[], posicao: Posicao, sucesso: string) {
    setOcupado(true);
    const pos = (l: LinhaProgramacao) => (typeof posicao === "number" ? posicao : posicao(l.data));
    const ok = await run(
      () => operacaoRepository.salvarServicos(linhas.map((l) => [l, pos(l)])).then(() => true),
      sucesso,
    );
    setOcupado(false);
    return Boolean(ok);
  }

  async function salvar(
    linhaOuLinhas: LinhaProgramacao | LinhaProgramacao[],
    posicao: Posicao,
    sucesso: string,
  ) {
    const linhas = (Array.isArray(linhaOuLinhas) ? linhaOuLinhas : [linhaOuLinhas]).map((l) => ({
      ...l,
      conflitoConfirmado: false,
    }));
    setOcupado(true);
    let mensagens: string[];
    try {
      const minhas = linhas.map(alocacaoDaLinha);
      const ids = new Set(minhas.map((a) => a.id));
      const externas = await operacaoRepository.alocacoesExistentes(
        linhas.map((l) => l.data),
        linhas.flatMap((l) => (l.id ? [l.id] : [])),
      );
      // The same service on its own days is not a conflict.
      const conflitos = detectarConflitos([...minhas, ...externas]).filter(
        (c) => ids.has(c.alocacoes[0]) !== ids.has(c.alocacoes[1]),
      );
      mensagens = [
        ...new Set(
          conflitos.map((c) => {
            const outro = externas.find((a) => a.id === c.alocacoes.find((id) => !ids.has(id)));
            if (c.recurso === "colaborador") {
              const nome = abreviarNome(
                recursos.colaboradores.find((x) => x.id === c.recursoId)?.nome ?? "Colaborador",
              );
              return `${nome} já está programado em outro serviço neste dia (${outro?.descricao ?? "serviço não identificado"}). Confirmar que estará nos dois serviços?`;
            }
            return `O veículo selecionado também está em ${outro?.descricao ?? "outro serviço"} neste dia. Confirmar o compartilhamento?`;
          }),
        ),
      ];
    } catch (erro) {
      setOcupado(false);
      toast.error(erro instanceof Error ? erro.message : "Não foi possível verificar os recursos.");
      return false;
    }
    setOcupado(false);
    if (!mensagens.length) return gravar(linhas, posicao, sucesso);
    return new Promise<boolean>((resolver) =>
      setPendente({ linhas, posicao, sucesso, mensagens, resolver }),
    );
  }

  const dialogo = pendente && (
    <ConfirmacaoConflitos
      mensagens={pendente.mensagens}
      salvando={ocupado}
      onConfirmar={() =>
        void gravar(
          pendente.linhas.map((l) => ({ ...l, conflitoConfirmado: true })),
          pendente.posicao,
          pendente.sucesso,
        ).then((ok) => {
          pendente.resolver(ok);
          setPendente(null);
        })
      }
      onCancelar={() => {
        pendente.resolver(false);
        setPendente(null);
      }}
    />
  );

  return { ocupado, salvar, dialogo };
}
