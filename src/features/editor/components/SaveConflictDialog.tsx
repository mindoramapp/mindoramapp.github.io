// Shown when this tab's version of a map can't be saved because the map changed elsewhere (another
// tab or device), or when this device holds unsaved edits made on an older version. Nothing is
// dropped without the person choosing: keep their version as a copy, download it, or open the
// version that is on the server.
import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { asPlanLimitError } from "@/features/subscriptions";
import { exportMap } from "@/lib/export";
import { createBlankMap, upsertMap, type MindMap } from "@/store/maps";
import type { MapContent } from "@/features/editor/mapSaver";

export interface ConflictResolution {
  /** Map to show in the editor now; null when the map no longer exists on the server. */
  open: MindMap | null;
  /** The copy that now holds this tab's version, when one was made. */
  copy?: MindMap;
}

interface Props {
  /** The map as this tab knows it (name, folder, mode). */
  map: MindMap;
  /** What the server has now; null when the map was deleted elsewhere. */
  latest: MindMap | null;
  /** This tab's (or this device's) version of the content. */
  local: MapContent;
  onResolved: (resolution: ConflictResolution) => void;
}

export function SaveConflictDialog({ map, latest, local, onResolved }: Props) {
  const [busy, setBusy] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const keepAsCopy = async () => {
    setBusy(true);
    setCopyError(null);
    const copy: MindMap = {
      ...createBlankMap(
        { id: map.ownerId, email: map.ownerEmail },
        `${map.title} (minha versão)`,
        map.mode,
        {
          folderId: latest ? latest.folderId : map.folderId,
          viewport: map.viewport,
        },
      ),
      nodes: local.nodes,
      edges: local.edges,
    };
    try {
      await upsertMap(copy);
    } catch (error) {
      console.error("Falha ao criar a cópia do mapa em conflito", error);
      setCopyError(
        asPlanLimitError(error)
          ? "Seu plano chegou ao limite de mapas, então a cópia não foi criada. Baixe sua versão em arquivo: ela também continua guardada neste aparelho."
          : "Não foi possível criar a cópia agora. Sua versão continua guardada neste aparelho; tente de novo ou baixe em arquivo.",
      );
      setBusy(false);
      return;
    }
    onResolved({ open: latest, copy });
  };

  const download = () =>
    exportMap("json", { ...map, title: `${map.title} (minha versão)` }, local.nodes, local.edges)
      .then(() => toast.success("Arquivo baixado. Você pode importá-lo no painel de mapas."))
      .catch((error) => {
        console.error("Falha ao baixar a versão local", error);
        toast.error("Não foi possível baixar o arquivo agora.");
      });

  return (
    <Dialog open>
      <DialogContent
        className="[&>button:last-child]:hidden"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            {latest ? "Este mapa mudou em outro lugar" : "Este mapa foi excluído em outro lugar"}
          </DialogTitle>
          <DialogDescription>
            {latest
              ? "Ele foi editado em outra aba ou aparelho, e as alterações desta tela não foram salvas por cima. Escolha o que fazer: nada é apagado sem a sua escolha."
              : "As alterações desta tela não foram salvas. Guarde a sua versão como um mapa novo ou baixe em arquivo."}
          </DialogDescription>
        </DialogHeader>

        {copyError && (
          <p
            role="alert"
            className="rounded-md bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300"
          >
            {copyError}
          </p>
        )}

        <DialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => void keepAsCopy()}
            className="w-full rounded-full pointer-coarse:min-h-11 bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            {busy ? "Criando a cópia…" : "Guardar a minha versão como cópia"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void download()}
            className="w-full rounded-full pointer-coarse:min-h-11 border px-4 py-2 text-sm hover:bg-muted disabled:opacity-60"
          >
            Baixar a minha versão em arquivo
          </button>
          {latest && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onResolved({ open: latest })}
              className="w-full rounded-full pointer-coarse:min-h-11 px-4 py-2 text-sm text-muted-foreground hover:bg-muted disabled:opacity-60"
            >
              Abrir a versão salva e descartar a desta tela
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
