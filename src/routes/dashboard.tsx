import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  Clock,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  LayoutTemplate,
  Lightbulb,
  List,
  ListChecks,
  MoreHorizontal,
  Network,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Header } from "@/components/Header";
import { downloadFile, parseImportedMap } from "@/lib/export";
import type { MapLayout } from "@/lib/layout";
import { FolderTree, type DragItem } from "@/features/folders/components/FolderTree";
import {
  buildFolderExport,
  canMoveFolder,
  isFolderExport,
  parseFolderImport,
} from "@/features/folders/folderTree";
import { MapThumbnail } from "@/features/dashboard/MapThumbnail";
import { TemplateGallery } from "@/features/dashboard/TemplateGallery";
import type { TemplateEntry } from "@/features/dashboard/templates";
import { ReviewToday } from "@/features/review/components/ReviewToday";
import { reportActionError, runAction } from "@/lib/feedback";
import {
  isFreePlan,
  markNudged,
  shouldNudge,
  UpgradeBanner,
  usageOf,
  useEntitlements,
  useUpgrade,
} from "@/features/subscriptions";
import { RenewalBanner } from "@/features/billing";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/store/auth";
import {
  createBlankMap,
  createFolder,
  createMapFromOutline,
  createMapFromTemplate,
  deleteFolder,
  deleteMap,
  loadFolders,
  loadMaps,
  upsertFolder,
  updateMapFields,
  upsertMap,
  type MindFolder,
  type MindMap,
  type TemplateId,
} from "@/store/maps";

type LibraryTab = "recent" | "favorites" | "folders";
type LibraryView = "grid" | "list";

const VIEW_KEY = "mindora-library-view";

/** Shortcuts under the creation box: each starts a map from a template. */
const SUGGESTIONS: { template: TemplateId; label: string; icon: React.ReactNode }[] = [
  { template: "study", label: "Resumo para prova", icon: <BookOpen size={13} /> },
  { template: "brainstorm", label: "Chuva de ideias", icon: <Lightbulb size={13} /> },
  { template: "project", label: "Plano de projeto", icon: <ListChecks size={13} /> },
];

const readView = (): LibraryView => {
  try {
    return window.localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const Route = createFileRoute("/dashboard")({
  head: () => ({ meta: [{ title: "Meus mapas - Mindora" }] }),
  component: DashboardPage,
});

function DashboardPage() {
  const { user, initialized, init } = useAuth();
  const navigate = useNavigate();
  const [maps, setMaps] = useState<MindMap[]>([]);
  const [folders, setFolders] = useState<MindFolder[]>([]);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [organizationOpen, setOrganizationOpen] = useState(false);
  const refreshEntitlements = useEntitlements((state) => state.refresh);
  const [loadingMaps, setLoadingMaps] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [tab, setTab] = useState<LibraryTab>("recent");
  const [view, setView] = useState<LibraryView>(readView);
  const [searchOpen, setSearchOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const entitlements = useEntitlements((state) => state.entitlements);
  const openUpgrade = useUpgrade((state) => state.open);
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [folderModalMode, setFolderModalMode] = useState<"create" | "rename">("create");
  const [folderBeingEdited, setFolderBeingEdited] = useState<MindFolder | null>(null);
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState<MindFolder | null>(null);
  const [confirmDeleteMap, setConfirmDeleteMap] = useState<MindMap | null>(null);
  const [folderName, setFolderName] = useState("");
  const [mapToRename, setMapToRename] = useState<MindMap | null>(null);
  const [mapToMove, setMapToMove] = useState<MindMap | null>(null);
  const [search, setSearch] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [dragged, setDragged] = useState<DragItem>(null);
  const [mapDropTarget, setMapDropTarget] = useState<string | null>(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    if (!initialized) return;
    if (!user) {
      navigate({ to: "/login", replace: true });
      return;
    }

    if (user.role !== "superadmin" && !user.accessGranted) {
      navigate({ to: "/activate" });
    }
  }, [initialized, user, navigate]);

  const userId = user?.id;
  const userEmail = user?.email;
  const hasAccess = Boolean(user && (user.role === "superadmin" || user.accessGranted));

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      if (!userId || !userEmail || !hasAccess) {
        setLoadingMaps(false);
        return;
      }

      setLoadingMaps(true);
      setLoadFailed(false);

      try {
        const [loadedMaps, loadedFolders] = await Promise.all([
          loadMaps({ id: userId, email: userEmail }),
          loadFolders({ id: userId, email: userEmail }),
        ]);
        void refreshEntitlements();
        if (!cancelled) {
          setMaps(loadedMaps.sort((a, b) => b.updatedAt - a.updatedAt));
          setFolders(loadedFolders);
          setExpandedFolders((current) => ({
            ...Object.fromEntries(loadedFolders.map((folder) => [folder.id, true])),
            ...current,
          }));
        }
      } catch (error) {
        console.error("Falha ao carregar dashboard", error);
        if (!cancelled) {
          setMaps([]);
          setFolders([]);
          setLoadFailed(true);
        }
      } finally {
        if (!cancelled) setLoadingMaps(false);
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [userId, userEmail, hasAccess, refreshEntitlements, loadAttempt]);

  const folderChildren = useMemo(() => {
    const map = new Map<string | null, MindFolder[]>();
    folders.forEach((folder) => {
      const key = folder.parentId || null;
      const current = map.get(key) || [];
      current.push(folder);
      map.set(
        key,
        current.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
      );
    });
    return map;
  }, [folders]);

  const folderMap = useMemo(() => new Map(folders.map((folder) => [folder.id, folder])), [folders]);

  const breadcrumbs = useMemo(() => {
    if (!selectedFolderId) return [];
    const chain: MindFolder[] = [];
    let current = folderMap.get(selectedFolderId) || null;
    while (current) {
      chain.unshift(current);
      current = current.parentId ? folderMap.get(current.parentId) || null : null;
    }
    return chain;
  }, [folderMap, selectedFolderId]);

  const favoriteMaps = useMemo(() => maps.filter((map) => map.isFavorite), [maps]);

  const filteredMaps = useMemo(() => {
    const normalizedSearch = search
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .trim();
    return maps
      .filter((map) => (tab === "favorites" ? map.isFavorite : true))
      .filter((map) =>
        tab === "folders" && selectedFolderId ? map.folderId === selectedFolderId : true,
      )
      .filter((map) => {
        if (!normalizedSearch) return true;
        const haystack = map.title
          .normalize("NFD")
          .replace(/\p{Diacritic}/gu, "")
          .toLowerCase();
        return haystack.includes(normalizedSearch);
      });
  }, [maps, search, selectedFolderId, tab]);

  // Once a week at most, Free accounts one map away from the limit get a reminder.
  useEffect(() => {
    if (loadingMaps || !entitlements || !isFreePlan(entitlements)) return;
    const usage = usageOf(entitlements, "max_maps");
    if (usage.limit === null || usage.used < 1 || usage.used !== usage.limit - 1) return;
    if (!shouldNudge()) return;
    markNudged();
    openUpgrade("near_limit", usage.limit);
  }, [loadingMaps, entitlements, openUpgrade]);

  const refreshData = async () => {
    if (!user) return;
    const [loadedMaps, loadedFolders] = await Promise.all([
      loadMaps({ id: user.id, email: user.email }),
      loadFolders({ id: user.id, email: user.email }),
    ]);
    setMaps(loadedMaps.sort((a, b) => b.updatedAt - a.updatedAt));
    setFolders(loadedFolders);
  };

  /** New maps go to the open folder only while the Pastas tab is showing it. */
  const targetFolderId = tab === "folders" ? selectedFolderId : null;

  /** Free accounts at the map limit see the upgrade window instead of an error. */
  const atMapLimit = () => {
    if (!entitlements) return false;
    const usage = usageOf(entitlements, "max_maps");
    if (!usage.reached) return false;
    openUpgrade("max_maps", usage.limit);
    return true;
  };

  const saveAndOpen = (build: () => MindMap) =>
    runAction(async () => {
      if (!user || atMapLimit()) return;
      const map = build();
      await upsertMap(map);
      void refreshEntitlements();
      setGalleryOpen(false);
      navigate({ to: "/editor/$id", params: { id: map.id } });
    }, "Não foi possível criar o mapa agora.");

  /** Creates a map from a template; a typed title also names the central idea. */
  const createMap = (templateId: TemplateId, customTitle = "", layout?: MapLayout) =>
    saveAndOpen(() => {
      const owner = { id: user!.id, email: user!.email };
      const name = customTitle.trim();
      if (templateId === "blank") {
        return createMapFromOutline(owner, name || "Novo mapa", {
          folderId: targetFolderId,
          layout,
        });
      }
      const map = createMapFromTemplate(owner, templateId, { folderId: targetFolderId });
      if (!name) return map;
      return {
        ...map,
        title: name,
        nodes: map.nodes.map((node) =>
          node.data.isRoot ? { ...node, data: { ...node.data, label: name } } : node,
        ),
      };
    });

  /** What was typed on the home screen: one line names the map, a list becomes its branches. */
  const createFromDraft = () => {
    const text = draft.trim();
    if (!text) return;
    void saveAndOpen(() =>
      createMapFromOutline({ id: user!.id, email: user!.email }, text, {
        folderId: targetFolderId,
      }),
    );
  };

  const applyTemplate = (entry: TemplateEntry) =>
    createMap(entry.template, draft.trim().split("\n")[0] ?? "", entry.layout);

  const openNewMap = () => setGalleryOpen(true);

  const chooseView = (next: LibraryView) => {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Without storage the choice just lasts until the page closes.
    }
  };

  const renameMap = (map: MindMap, name: string) =>
    runAction(async () => {
      setMaps((current) =>
        current.map((entry) => (entry.id === map.id ? { ...entry, title: name } : entry)),
      );
      // Only the name: this copy of the map may be older than the server's content.
      await updateMapFields(map, { title: name });
    }, "Não foi possível renomear o mapa agora.");

  const importMapFile = async (file: File) => {
    if (!user) return;
    let raw: string;
    let parsed: unknown;
    try {
      raw = await file.text();
      parsed = JSON.parse(raw);
    } catch {
      toast.error("O arquivo não é um JSON válido.");
      return;
    }
    if (isFolderExport(parsed)) {
      await importFolderTree(raw);
      return;
    }
    let imported: ReturnType<typeof parseImportedMap>;
    try {
      imported = parseImportedMap(raw);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ler o arquivo.");
      return;
    }
    await runAction(async () => {
      const map = {
        ...createBlankMap({ id: user.id, email: user.email }, imported.title, imported.mode, {
          folderId: targetFolderId,
          viewport: imported.viewport,
        }),
        nodes: imported.nodes,
        edges: imported.edges,
      };
      await upsertMap(map);
      void refreshEntitlements();
      toast.success("Mapa importado com sucesso.");
      navigate({ to: "/editor/$id", params: { id: map.id } });
    }, "Não foi possível importar o mapa agora.");
  };

  /** Recreates an exported folder (subfolders + maps) inside the current folder. */
  const importFolderTree = async (raw: string) => {
    if (!user) return;
    let tree: ReturnType<typeof parseFolderImport>;
    try {
      tree = parseFolderImport(raw);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ler a pasta.");
      return;
    }
    const owner = { id: user.id, email: user.email };
    const idOf = new Map<string, string>();
    let foldersDone = 0;
    let mapsDone = 0;
    try {
      for (const entry of tree.folders) {
        const parentId = entry.parentKey ? (idOf.get(entry.parentKey) ?? null) : targetFolderId;
        const folder = createFolder(owner, entry.name, parentId);
        await upsertFolder(folder);
        idOf.set(entry.key, folder.id);
        foldersDone += 1;
      }
      for (const { folderKey, map: imported } of tree.maps) {
        await upsertMap({
          ...createBlankMap(owner, imported.title, imported.mode, {
            folderId: idOf.get(folderKey) ?? null,
            viewport: imported.viewport,
          }),
          nodes: imported.nodes,
          edges: imported.edges,
        });
        mapsDone += 1;
      }
      toast.success(
        `Pasta “${tree.name}” importada: ${foldersDone} pasta(s) e ${mapsDone} mapa(s).`,
      );
    } catch (error) {
      reportActionError(error, "A importação parou no meio.");
      if (foldersDone || mapsDone) {
        toast.message(`Importado até aqui: ${foldersDone} pasta(s) e ${mapsDone} mapa(s).`);
      }
    } finally {
      await refreshData();
      void refreshEntitlements();
    }
  };

  const exportFolder = (folder: MindFolder) => {
    const data = buildFolderExport(folder.id, folders, maps);
    const slug =
      folder.name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .toLowerCase() || "pasta";
    downloadFile(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      `pasta-${slug}.json`,
    );
    toast.success(
      `Pasta exportada com ${data.maps.length} mapa(s). Importe em qualquer conta pelo botão Importar.`,
    );
  };

  const moveFolder = (folderId: string, parentId: string | null) =>
    runAction(async () => {
      const folder = folders.find((entry) => entry.id === folderId);
      if (!folder || folder.parentId === parentId || !canMoveFolder(folderId, parentId, folders))
        return;
      await upsertFolder({ ...folder, parentId, updatedAt: Date.now() });
      if (parentId) setExpandedFolders((current) => ({ ...current, [parentId]: true }));
      await refreshData();
      toast.success(parentId ? "Pasta movida." : "Pasta movida para o topo.");
    }, "Não foi possível mover a pasta agora.");

  const renameFolder = (folder: MindFolder, name: string) =>
    runAction(async () => {
      const updated = { ...folder, name, updatedAt: Date.now() };
      setFolders((current) => current.map((entry) => (entry.id === folder.id ? updated : entry)));
      await upsertFolder(updated);
    }, "Não foi possível renomear a pasta agora.");

  /** New folder (named inline right away); optionally moving maps into it. */
  const createFolderInline = (parentId: string | null, mapsToMove: MindMap[] = []) =>
    runAction(async () => {
      if (!user) return;
      const folder = createFolder({ id: user.id, email: user.email }, "Nova pasta", parentId);
      await upsertFolder(folder);
      for (const map of mapsToMove) await updateMapFields(map, { folderId: folder.id });
      if (parentId) setExpandedFolders((current) => ({ ...current, [parentId]: true }));
      setOrganizationOpen(true);
      await refreshData();
      void refreshEntitlements();
      setRenamingFolderId(folder.id);
      if (mapsToMove.length) toast.success("Pasta criada com os dois mapas. Dê um nome a ela.");
    }, "Não foi possível criar a pasta agora.");

  const submitFolderModal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;

    await runAction(async () => {
      await saveFolderModal();
      setFolderName("");
      setFolderBeingEdited(null);
      setShowFolderModal(false);
    }, "Não foi possível salvar a pasta agora.");
  };

  const saveFolderModal = async () => {
    if (!user) return;
    if (folderModalMode === "create") {
      const folder = createFolder(
        { id: user.id, email: user.email },
        folderName || "Nova pasta",
        targetFolderId,
      );
      await upsertFolder(folder);
      void refreshEntitlements();
      setFolders((current) =>
        [...current, folder].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
      );
      setExpandedFolders((current) => ({ ...current, [folder.id]: true }));
      toast.success("Pasta criada.");
    } else if (folderBeingEdited) {
      const updatedFolder = {
        ...folderBeingEdited,
        name: folderName.trim() || folderBeingEdited.name,
        updatedAt: Date.now(),
      };
      await upsertFolder(updatedFolder);
      await refreshData();
      toast.success("Pasta renomeada.");
    }
  };

  const toggleFolder = (folderId: string) => {
    setExpandedFolders((current) => ({ ...current, [folderId]: !current[folderId] }));
  };

  const openCreateFolderModal = () => {
    setFolderModalMode("create");
    setFolderName("");
    setFolderBeingEdited(null);
    setShowFolderModal(true);
  };

  const openRenameFolderModal = (folder: MindFolder) => {
    setFolderModalMode("rename");
    setFolderName(folder.name);
    setFolderBeingEdited(folder);
    setShowFolderModal(true);
  };

  const toggleFavorite = (map: MindMap) =>
    runAction(async () => {
      await updateMapFields(map, { isFavorite: !map.isFavorite });
      await refreshData();
      toast.success(
        map.isFavorite ? "Mapa removido dos favoritos." : "Mapa adicionado aos favoritos.",
      );
    }, "Não foi possível atualizar os favoritos agora.");

  const moveMapHandler = (map: MindMap, folderId: string | null) =>
    runAction(async () => {
      await updateMapFields(map, { folderId });
      await refreshData();
      toast.success(
        folderId
          ? `Mapa movido para “${folders.find((folder) => folder.id === folderId)?.name ?? "a pasta"}”.`
          : "Mapa movido para Início.",
      );
    }, "Não foi possível mover o mapa agora.");

  if (!initialized) return null;
  if (!user) return null;
  if (user.role !== "superadmin" && !user.accessGranted) return null;

  const currentFolderName =
    tab === "folders" && selectedFolderId ? folderMap.get(selectedFolderId)?.name : null;
  const firstName = user.name?.trim().split(/\s+/)[0];

  const dragProps = (map: MindMap) => ({
    draggable: true,
    onDragStart: (event: React.DragEvent) => {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", map.title);
      setDragged({ type: "map", id: map.id });
    },
    onDragEnd: () => {
      setDragged(null);
      setMapDropTarget(null);
    },
    onDragOver: (event: React.DragEvent) => {
      if (dragged?.type !== "map" || dragged.id === map.id) return;
      event.preventDefault();
      setMapDropTarget(map.id);
    },
    onDragLeave: () => setMapDropTarget((current) => (current === map.id ? null : current)),
    onDrop: (event: React.DragEvent) => {
      event.preventDefault();
      setMapDropTarget(null);
      const source = dragged?.type === "map" ? maps.find((entry) => entry.id === dragged.id) : null;
      setDragged(null);
      if (!source || source.id === map.id) return;
      // Like app icons on a phone: dropping a map on another groups both in a new folder.
      void createFolderInline(map.folderId ?? null, [map, source]);
    },
  });

  const openMap = (map: MindMap) => navigate({ to: "/editor/$id", params: { id: map.id } });
  const folderLabel = (map: MindMap) =>
    map.folderId ? (folderMap.get(map.folderId)?.name ?? null) : null;

  const tabs: { id: LibraryTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: "recent", label: "Recentes", icon: <Clock size={15} /> },
    { id: "favorites", label: "Favoritos", icon: <Star size={15} />, count: favoriteMaps.length },
    { id: "folders", label: "Pastas", icon: <Folder size={15} />, count: folders.length },
  ];

  const mapActions = (map: MindMap) => (
    <>
      <button
        type="button"
        onClick={() => void toggleFavorite(map)}
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors pointer-coarse:h-11 pointer-coarse:w-11 ${map.isFavorite ? "text-amber-500" : "text-muted-foreground hover:text-amber-500"}`}
        title={map.isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
        aria-label={map.isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
        aria-pressed={map.isFavorite}
      >
        <Star size={15} className={map.isFavorite ? "fill-current" : ""} />
      </button>
      <MapCardMenu
        onRename={() => setMapToRename(map)}
        onMove={() => setMapToMove(map)}
        onDelete={() => setConfirmDeleteMap(map)}
      />
    </>
  );

  const mapsContent =
    filteredMaps.length === 0 ? (
      <div className="flex flex-col items-center rounded-2xl border border-border bg-card px-4 py-16 text-center">
        {loadFailed ? (
          <>
            <Network className="mb-3 text-muted-foreground" />
            <p className="font-medium">Não foi possível carregar seus mapas</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Eles continuam guardados. Confira a internet e tente de novo.
            </p>
            <button
              type="button"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              className="mt-4 inline-flex min-h-10 items-center rounded-xl border border-border px-4 text-sm font-medium hover:bg-muted"
            >
              Tentar de novo
            </button>
          </>
        ) : search.trim() ? (
          <>
            <Search className="mb-3 text-muted-foreground" />
            <p className="font-medium text-muted-foreground">Nenhum mapa com “{search.trim()}”</p>
            <button
              type="button"
              onClick={() => setSearch("")}
              className="mt-2 text-sm font-medium text-primary hover:underline"
            >
              Limpar busca
            </button>
          </>
        ) : tab === "favorites" ? (
          <>
            <Star className="mb-3 text-muted-foreground" />
            <p className="font-medium text-muted-foreground">Nenhum favorito ainda</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Toque na estrela de um mapa para ele aparecer aqui.
            </p>
          </>
        ) : maps.length === 0 ? (
          <>
            <Network className="mb-3 text-muted-foreground" />
            <p className="font-medium text-muted-foreground">Nenhum mapa ainda</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Escreva o tema lá em cima ou comece por um modelo.
            </p>
            <button
              type="button"
              onClick={openNewMap}
              className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-4 text-sm font-medium hover:bg-muted"
            >
              <LayoutTemplate size={15} /> Ver modelos
            </button>
          </>
        ) : (
          <>
            <FileText className="mb-3 text-muted-foreground" />
            <p className="font-medium text-muted-foreground">Esta pasta está vazia</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Crie um mapa aqui ou arraste um mapa até ela.
            </p>
            <button
              type="button"
              onClick={openNewMap}
              className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-4 text-sm font-medium hover:bg-muted"
            >
              <Plus size={15} /> Novo mapa nesta pasta
            </button>
          </>
        )}
      </div>
    ) : view === "grid" ? (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filteredMaps.map((map) => (
          <div
            key={map.id}
            {...dragProps(map)}
            className={`group relative overflow-hidden rounded-2xl border bg-card transition hover:border-primary/50 hover:shadow-[var(--shadow-soft)] ${
              mapDropTarget === map.id
                ? "scale-[1.02] border-primary ring-4 ring-primary/20"
                : "border-border"
            }`}
          >
            <button
              type="button"
              onClick={() => openMap(map)}
              className="block w-full text-left"
              aria-label={`Abrir ${map.title}`}
            >
              <div className="h-36 border-b border-border bg-muted/40 p-4">
                <MapThumbnail nodes={map.nodes} edges={map.edges} className="h-full w-full" />
              </div>
              <div className="px-4 pb-3.5 pt-3 pr-20">
                <h3 className="truncate font-semibold">{map.title}</h3>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {plural(map.nodes.length, "ideia", "ideias")} ·{" "}
                  {new Date(map.updatedAt).toLocaleDateString("pt-BR")}
                  {folderLabel(map) && tab !== "folders" ? ` · ${folderLabel(map)}` : ""}
                </p>
              </div>
            </button>
            <div className="absolute bottom-3 right-2 flex items-center">{mapActions(map)}</div>
          </div>
        ))}
      </div>
    ) : (
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="hidden grid-cols-[minmax(0,1fr)_160px_90px_110px_80px] items-center gap-3 border-b border-border px-4 py-2.5 text-xs font-medium text-muted-foreground md:grid">
          <span>Nome</span>
          <span>Pasta</span>
          <span>Ideias</span>
          <span>Editado</span>
          <span className="sr-only">Ações</span>
        </div>
        {filteredMaps.map((map) => (
          <div
            key={map.id}
            {...dragProps(map)}
            className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-2 last:border-b-0 hover:bg-muted/40 md:grid-cols-[minmax(0,1fr)_160px_90px_110px_80px] ${
              mapDropTarget === map.id ? "bg-primary/10 ring-2 ring-inset ring-primary" : ""
            }`}
          >
            <button
              type="button"
              onClick={() => openMap(map)}
              className="flex min-w-0 items-center gap-3 py-1 text-left"
            >
              <span className="h-9 w-14 shrink-0 overflow-hidden rounded-lg border border-border bg-muted/40 p-1">
                <MapThumbnail nodes={map.nodes} edges={map.edges} className="h-full w-full" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{map.title}</span>
                <span className="block truncate text-xs text-muted-foreground md:hidden">
                  {plural(map.nodes.length, "ideia", "ideias")} ·{" "}
                  {new Date(map.updatedAt).toLocaleDateString("pt-BR")}
                </span>
              </span>
            </button>
            <span className="hidden truncate text-sm text-muted-foreground md:block">
              {folderLabel(map) ?? "—"}
            </span>
            <span className="hidden text-sm text-muted-foreground md:block">
              {map.nodes.length}
            </span>
            <span className="hidden text-sm text-muted-foreground md:block">
              {new Date(map.updatedAt).toLocaleDateString("pt-BR")}
            </span>
            <div className="flex items-center justify-end">{mapActions(map)}</div>
          </div>
        ))}
      </div>
    );

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <Header />
      <input
        ref={importInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          setGalleryOpen(false);
          if (file) void importMapFile(file);
        }}
      />
      <main className="relative flex-1">
        <div
          aria-hidden
          className="home-dots pointer-events-none absolute inset-x-0 top-0 h-[440px]"
        />

        {/* ── Create: greeting, one box and a few starting points ── */}
        <section className="relative mx-auto w-full max-w-3xl px-4 pb-6 pt-10 text-center sm:pt-16">
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            Olá{firstName ? `, ${firstName}` : ""}!
          </h1>
          <p className="mt-2 text-lg font-medium text-muted-foreground sm:text-xl">
            O que você quer estudar hoje?
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              createFromDraft();
            }}
            className="mx-auto mt-7 max-w-2xl rounded-2xl border border-border bg-card p-3 text-left shadow-[var(--shadow-soft)] transition focus-within:border-primary/60 focus-within:ring-4 focus-within:ring-primary/10"
          >
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  createFromDraft();
                }
              }}
              rows={3}
              maxLength={20000}
              placeholder="Escreva o tema do mapa, ou cole uma lista de tópicos: a primeira linha vira a ideia central e as outras, os ramos."
              aria-label="Tema do novo mapa"
              className="w-full resize-none bg-transparent px-2 py-1.5 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground/80"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:min-h-11"
                title="Criar a partir de um mapa ou pasta exportados em JSON"
              >
                <Upload size={14} /> Importar arquivo
              </button>
              <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">
                Enter cria o mapa · Shift+Enter pula linha
              </span>
              <button
                type="submit"
                disabled={!draft.trim()}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition hover:bg-primary/90 disabled:bg-muted disabled:text-muted-foreground pointer-coarse:h-11 pointer-coarse:w-11 ml-auto sm:ml-0"
                aria-label="Criar mapa"
                title="Criar mapa"
              >
                <ArrowRight size={17} />
              </button>
            </div>
          </form>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion.template}
                type="button"
                onClick={() =>
                  void createMap(suggestion.template, draft.trim().split("\n")[0] ?? "")
                }
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border bg-card/80 px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground pointer-coarse:min-h-11"
              >
                {suggestion.icon} {suggestion.label}
              </button>
            ))}
            <button
              type="button"
              onClick={openNewMap}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border bg-card/80 px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground pointer-coarse:min-h-11"
            >
              <LayoutTemplate size={13} /> Ver todos os modelos
            </button>
          </div>
        </section>

        {maps.length > 0 && <ReviewToday maps={maps} userId={user.id} />}

        {maps.length > 0 && (
          <div className="relative mx-auto flex w-full max-w-2xl items-center gap-4 px-4 py-3">
            <span className="h-px flex-1 bg-border" />
            <span className="text-base font-medium text-muted-foreground sm:text-lg">
              ou continue de onde parou.
            </span>
            <span className="h-px flex-1 bg-border" />
          </div>
        )}

        {/* ── Library ── */}
        <section className="relative mx-auto w-full max-w-6xl px-4 pb-16 pt-6">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-xl font-semibold tracking-tight sm:text-2xl">
              Minha biblioteca
            </h2>
            {searchOpen || search ? (
              <label className="relative order-last w-full sm:order-none sm:w-64">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  autoFocus
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setSearch("");
                      setSearchOpen(false);
                    }
                  }}
                  placeholder="Buscar mapas"
                  aria-label="Buscar mapas pelo nome"
                  className="w-full rounded-xl border border-border bg-card py-2 pl-9 pr-9 text-sm outline-none focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setSearchOpen(false);
                  }}
                  className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                  aria-label="Fechar busca"
                >
                  <X size={14} />
                </button>
              </label>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11"
                aria-label="Buscar mapas"
                title="Buscar mapas"
              >
                <Search size={17} />
              </button>
            )}
            <button
              type="button"
              onClick={() => chooseView(view === "grid" ? "list" : "grid")}
              className="hidden h-9 w-9 place-items-center sm:grid rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11"
              aria-label={view === "grid" ? "Ver em lista" : "Ver em grade"}
              title={view === "grid" ? "Ver em lista" : "Ver em grade"}
            >
              {view === "grid" ? <List size={17} /> : <LayoutGrid size={17} />}
            </button>
            <NewMenu
              onBlank={() => void createMap("blank")}
              onTemplate={openNewMap}
              onImport={() => importInputRef.current?.click()}
              onFolder={() => {
                setTab("folders");
                openCreateFolderModal();
              }}
            />
          </div>

          <div
            role="tablist"
            aria-label="Biblioteca"
            className="mt-4 flex gap-5 overflow-x-auto overflow-y-hidden border-b border-border [scrollbar-width:none]"
          >
            {tabs.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={tab === entry.id}
                onClick={() => setTab(entry.id)}
                className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 pb-2.5 pt-1 text-sm font-medium transition-colors pointer-coarse:min-h-11 ${
                  tab === entry.id
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {entry.icon} {entry.label}
                {entry.count ? (
                  <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground">
                    {entry.count}
                  </span>
                ) : null}
              </button>
            ))}
          </div>

          <div className="mt-5 space-y-4">
            <div className="empty:hidden">
              <RenewalBanner />
            </div>
            <UpgradeBanner />

            {loadingMaps ? (
              <div
                className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
                aria-label="Carregando mapas"
              >
                {[0, 1, 2].map((index) => (
                  <div key={index} className="h-52 animate-pulse rounded-2xl bg-muted" />
                ))}
              </div>
            ) : tab === "folders" ? (
              <div className="grid gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
                <aside className="self-start rounded-2xl border border-border bg-card p-4 lg:sticky lg:top-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Pastas</h3>
                    <button
                      type="button"
                      onClick={openCreateFolderModal}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted pointer-coarse:min-h-11"
                      title={
                        currentFolderName
                          ? `Nova pasta dentro de “${currentFolderName}”`
                          : "Nova pasta"
                      }
                    >
                      <Plus size={12} /> Pasta
                    </button>
                  </div>
                  <FolderTree
                    folders={folders}
                    selectedId={selectedFolderId}
                    onSelect={setSelectedFolderId}
                    expanded={expandedFolders}
                    onToggle={toggleFolder}
                    dragged={dragged}
                    onDragChange={setDragged}
                    onMoveMap={(mapId, folderId) => {
                      const map = maps.find((entry) => entry.id === mapId);
                      if (map && map.folderId !== folderId) void moveMapHandler(map, folderId);
                    }}
                    onMoveFolder={(folderId, parentId) => void moveFolder(folderId, parentId)}
                    renamingId={renamingFolderId}
                    onRenamingChange={setRenamingFolderId}
                    onRename={(folder, name) => void renameFolder(folder, name)}
                    onCreateSubfolder={(parentId) => void createFolderInline(parentId)}
                    onExport={exportFolder}
                    onDelete={setConfirmDeleteFolder}
                  />
                  {maps.length > 1 && (
                    <p className="mt-3 hidden text-xs leading-relaxed text-muted-foreground pointer-fine:block">
                      Dica: arraste um mapa até uma pasta para guardá-lo, ou sobre outro mapa para
                      criar uma pasta com os dois.
                    </p>
                  )}
                </aside>
                <div className="min-w-0">
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => setSelectedFolderId(null)}
                      className={`hover:text-foreground ${selectedFolderId ? "" : "font-semibold text-foreground"}`}
                    >
                      Todos os mapas
                    </button>
                    {breadcrumbs.map((folder) => (
                      <span key={folder.id} className="inline-flex items-center gap-2">
                        <ChevronRight size={13} />
                        <button
                          type="button"
                          onClick={() => setSelectedFolderId(folder.id)}
                          className={`hover:text-foreground ${folder.id === selectedFolderId ? "font-semibold text-foreground" : ""}`}
                        >
                          {folder.name}
                        </button>
                      </span>
                    ))}
                    <span className="ml-auto text-xs">
                      {plural(filteredMaps.length, "mapa", "mapas")}
                    </span>
                  </div>
                  {mapsContent}
                </div>
              </div>
            ) : (
              mapsContent
            )}
          </div>
        </section>
      </main>

      <TemplateGallery
        open={galleryOpen}
        onOpenChange={setGalleryOpen}
        onUse={(entry) => void applyTemplate(entry)}
      />

      <NameDialog
        open={Boolean(mapToRename)}
        title="Renomear mapa"
        label="Nome do mapa"
        initialValue={mapToRename?.title ?? ""}
        onClose={() => setMapToRename(null)}
        onSubmit={(name) => {
          if (mapToRename && name !== mapToRename.title) void renameMap(mapToRename, name);
          setMapToRename(null);
        }}
      />

      <Dialog open={Boolean(mapToMove)} onOpenChange={(open) => !open && setMapToMove(null)}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>Mover mapa</DialogTitle>
            <DialogDescription>
              {mapToMove ? `Para onde vai “${mapToMove.title}”?` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[50vh] space-y-1 overflow-y-auto">
            {[{ id: null as string | null, name: "Meus mapas (sem pasta)", depth: 0 }]
              .concat(flattenFolders(folderChildren, null, 0))
              .map((entry) => {
                const current = (mapToMove?.folderId ?? null) === entry.id;
                return (
                  <button
                    key={entry.id ?? "root"}
                    type="button"
                    disabled={current}
                    onClick={() => {
                      if (mapToMove) void moveMapHandler(mapToMove, entry.id);
                      setMapToMove(null);
                    }}
                    style={{ paddingLeft: `${0.75 + entry.depth * 1}rem` }}
                    className="flex min-h-10 w-full items-center gap-2 rounded-lg pr-3 text-left text-sm hover:bg-muted disabled:pointer-events-none disabled:opacity-50 pointer-coarse:min-h-11"
                  >
                    {entry.id ? (
                      <Folder size={15} className="shrink-0 text-muted-foreground" />
                    ) : (
                      <FolderOpen size={15} className="shrink-0 text-muted-foreground" />
                    )}
                    <span className="truncate">{entry.name}</span>
                    {current && <span className="ml-auto text-xs">(atual)</span>}
                  </button>
                );
              })}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={showFolderModal}
        onOpenChange={(open) => {
          setShowFolderModal(open);
          if (!open) {
            setFolderName("");
            setFolderBeingEdited(null);
          }
        }}
      >
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>
              {folderModalMode === "create" ? "Nova pasta" : "Renomear pasta"}
            </DialogTitle>
            <DialogDescription>
              {folderModalMode === "create"
                ? currentFolderName
                  ? `A pasta será criada dentro de “${currentFolderName}”.`
                  : "Use pastas para separar mapas por assunto."
                : "Atualize o nome da pasta."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitFolderModal} className="space-y-4">
            <input
              autoFocus
              required
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              placeholder="Nome da pasta"
              className="w-full rounded-xl border border-border bg-input px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring"
            />
            <DialogFooter>
              <button
                type="button"
                onClick={() => setShowFolderModal(false)}
                className="rounded-xl px-4 py-2 hover:bg-muted"
              >
                Cancelar
              </button>
              <button className="rounded-xl bg-[image:var(--gradient-hero)] px-4 py-2 font-medium text-primary-foreground">
                {folderModalMode === "create" ? "Criar pasta" : "Salvar"}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(confirmDeleteFolder)}
        onOpenChange={(open) => !open && setConfirmDeleteFolder(null)}
      >
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>Excluir pasta</DialogTitle>
            <DialogDescription>
              {confirmDeleteFolder
                ? `A pasta “${confirmDeleteFolder.name}” será excluída. As subpastas também são excluídas. Os mapas não são apagados: voltam para Meus mapas.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setConfirmDeleteFolder(null)}
              className="rounded-xl px-4 py-2 hover:bg-muted"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                if (!confirmDeleteFolder || !user) return;
                void runAction(async () => {
                  await deleteFolder(confirmDeleteFolder.id, { id: user.id, email: user.email });
                  if (selectedFolderId === confirmDeleteFolder.id) setSelectedFolderId(null);
                  setConfirmDeleteFolder(null);
                  await refreshData();
                  void refreshEntitlements();
                  toast.success("Pasta excluída.");
                }, "Não foi possível excluir a pasta agora.");
              }}
              className="rounded-xl bg-destructive px-4 py-2 font-medium text-destructive-foreground"
            >
              Excluir
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(confirmDeleteMap)}
        onOpenChange={(open) => !open && setConfirmDeleteMap(null)}
      >
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>Excluir mapa</DialogTitle>
            <DialogDescription>
              {confirmDeleteMap
                ? `O mapa “${confirmDeleteMap.title}” será apagado para sempre. Isso não pode ser desfeito.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setConfirmDeleteMap(null)}
              className="rounded-xl px-4 py-2 hover:bg-muted"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                if (!confirmDeleteMap || !user) return;
                void runAction(async () => {
                  await deleteMap(confirmDeleteMap.id, { id: user.id, email: user.email });
                  setConfirmDeleteMap(null);
                  await refreshData();
                  void refreshEntitlements();
                  toast.success("Mapa excluído.");
                }, "Não foi possível excluir o mapa agora.");
              }}
              className="rounded-xl bg-destructive px-4 py-2 font-medium text-destructive-foreground"
            >
              Excluir
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function flattenFolders(
  children: Map<string | null, MindFolder[]>,
  parentId: string | null,
  depth: number,
): { id: string | null; name: string; depth: number }[] {
  return (children.get(parentId) ?? []).flatMap((folder) => [
    { id: folder.id as string | null, name: folder.name, depth: depth + 1 },
    ...flattenFolders(children, folder.id, depth + 1),
  ]);
}

/** "+ Novo": blank map, template gallery, import and new folder, like MindMeister's menu. */
function NewMenu({
  onBlank,
  onTemplate,
  onImport,
  onFolder,
}: {
  onBlank: () => void;
  onTemplate: () => void;
  onImport: () => void;
  onFolder: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as globalThis.Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item =
    "flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm hover:bg-muted pointer-coarse:min-h-11";
  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 pointer-coarse:min-h-11"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Plus size={16} /> Novo
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-40 mt-1.5 w-60 rounded-xl border border-border bg-card p-1.5 shadow-lg"
        >
          <button type="button" role="menuitem" onClick={run(onBlank)} className={item}>
            <Network size={15} className="text-muted-foreground" /> Novo mapa em branco
          </button>
          <button type="button" role="menuitem" onClick={run(onTemplate)} className={item}>
            <LayoutTemplate size={15} className="text-muted-foreground" /> A partir de um modelo
          </button>
          <div className="my-1 h-px bg-border" />
          <button type="button" role="menuitem" onClick={run(onImport)} className={item}>
            <Upload size={15} className="text-muted-foreground" /> Importar arquivo
          </button>
          <button type="button" role="menuitem" onClick={run(onFolder)} className={item}>
            <FolderPlus size={15} className="text-muted-foreground" /> Nova pasta
          </button>
        </div>
      )}
    </div>
  );
}

/** The occasional actions of a map card, behind one "⋯" button. */
function MapCardMenu({
  onRename,
  onMove,
  onDelete,
}: {
  onRename: () => void;
  onMove: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as globalThis.Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item =
    "flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm hover:bg-muted pointer-coarse:min-h-11";
  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={`grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11 ${open ? "bg-muted text-foreground" : ""}`}
        aria-label="Ações do mapa"
        title="Renomear, mover ou excluir"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-40 mt-1 w-48 rounded-xl border border-border bg-card p-1.5 shadow-lg"
        >
          <button type="button" role="menuitem" onClick={run(onRename)} className={item}>
            <Pencil size={15} className="text-muted-foreground" /> Renomear
          </button>
          <button type="button" role="menuitem" onClick={run(onMove)} className={item}>
            <FolderInput size={15} className="text-muted-foreground" /> Mover para pasta
          </button>
          <div className="my-1 h-px bg-border" />
          <button
            type="button"
            role="menuitem"
            onClick={run(onDelete)}
            className={`${item} text-destructive`}
          >
            <Trash2 size={15} /> Excluir
          </button>
        </div>
      )}
    </div>
  );
}

function NameDialog({
  open,
  title,
  label,
  initialValue,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  label: string;
  initialValue: string;
  onClose: () => void;
  onSubmit: (value: string) => void;
}) {
  const [value, setValue] = useState(initialValue);
  useEffect(() => {
    if (open) setValue(initialValue);
  }, [open, initialValue]);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="rounded-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{label}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (value.trim()) onSubmit(value.trim());
          }}
          className="space-y-4"
        >
          <input
            autoFocus
            required
            value={value}
            maxLength={120}
            onChange={(event) => setValue(event.target.value)}
            aria-label={label}
            className="w-full rounded-xl border border-border bg-input px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring"
          />
          <DialogFooter>
            <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 hover:bg-muted">
              Cancelar
            </button>
            <button className="rounded-xl bg-[image:var(--gradient-hero)] px-4 py-2 font-medium text-primary-foreground">
              Salvar
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
