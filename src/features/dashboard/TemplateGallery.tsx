// "Começar": the template gallery. Categories on the left, cards with a real drawing of each
// template, and a larger preview with "Usar modelo", like MindMeister's gallery.
import { useMemo, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Search } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { normalizeSearch } from "@/features/editor/branches";
import { templatePreview } from "@/store/maps";
import { CATEGORIES, TEMPLATE_ENTRIES, type Category, type TemplateEntry } from "./templates";
import { MapThumbnail } from "./MapThumbnail";

/** Drawing for a template: blank ones get a few sample branches so the shape is visible. */
function previewOf(entry: TemplateEntry) {
  if (entry.template !== "blank") return templatePreview(entry.template, entry.layout);
  return templatePreview("brainstorm", entry.layout);
}

export function TemplateGallery({
  open,
  onOpenChange,
  onUse,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUse: (entry: TemplateEntry) => void;
}) {
  const [category, setCategory] = useState<Category>("destaques");
  const [query, setQuery] = useState("");
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const previews = useMemo(
    () => new Map(TEMPLATE_ENTRIES.map((entry) => [entry.key, previewOf(entry)])),
    [],
  );

  const visible = useMemo(() => {
    const term = normalizeSearch(query);
    return TEMPLATE_ENTRIES.filter((entry) =>
      term
        ? normalizeSearch(`${entry.title} ${entry.description}`).includes(term)
        : entry.categories.includes(category),
    );
  }, [category, query]);

  const previewIndex = visible.findIndex((entry) => entry.key === previewKey);
  const preview = previewIndex >= 0 ? visible[previewIndex] : null;
  const step = (delta: number) => {
    if (!visible.length) return;
    const next = (previewIndex + delta + visible.length) % visible.length;
    setPreviewKey(visible[next].key);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setPreviewKey(null);
      }}
    >
      <DialogContent className="max-h-[90dvh] max-w-4xl gap-0 overflow-hidden rounded-3xl p-0">
        {preview ? (
          <div className="flex max-h-[90dvh] flex-col">
            <div className="flex items-center gap-2 border-b border-border px-5 py-4 pr-14">
              <button
                type="button"
                onClick={() => setPreviewKey(null)}
                className="grid h-9 w-9 place-items-center rounded-full hover:bg-muted"
                aria-label="Voltar aos modelos"
              >
                <ArrowLeft size={18} />
              </button>
              <DialogHeader className="min-w-0 flex-1 text-left">
                <DialogTitle className="truncate text-base">{preview.title}</DialogTitle>
                <DialogDescription className="sr-only">{preview.description}</DialogDescription>
              </DialogHeader>
              <button
                type="button"
                onClick={() => step(-1)}
                className="grid h-9 w-9 place-items-center rounded-full hover:bg-muted"
                aria-label="Modelo anterior"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                onClick={() => step(1)}
                className="grid h-9 w-9 place-items-center rounded-full hover:bg-muted"
                aria-label="Próximo modelo"
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 bg-muted/40 p-6">
              <MapThumbnail
                nodes={previews.get(preview.key)!.nodes}
                edges={previews.get(preview.key)!.edges}
                className="mx-auto h-[min(50dvh,360px)] w-full"
                showLabels={preview.template !== "blank"}
              />
            </div>
            <div className="flex flex-col gap-3 border-t border-border px-5 py-4 sm:flex-row sm:items-center">
              <p className="flex-1 text-sm text-muted-foreground">{preview.description}</p>
              <button
                type="button"
                onClick={() => onUse(preview)}
                className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 pointer-coarse:min-h-11"
              >
                Usar modelo
              </button>
            </div>
          </div>
        ) : (
          <div className="grid max-h-[90dvh] grid-rows-[auto_1fr] sm:grid-cols-[210px_minmax(0,1fr)] sm:grid-rows-1">
            <aside className="flex flex-col gap-1 border-b border-border p-5 sm:border-b-0 sm:border-r">
              <DialogHeader className="mb-3 text-left">
                <DialogTitle className="text-xl">Começar</DialogTitle>
                <DialogDescription>Escolha um modelo. Dá para mudar tudo depois.</DialogDescription>
              </DialogHeader>
              <div className="flex gap-1 overflow-x-auto sm:flex-col sm:overflow-visible">
                {CATEGORIES.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setCategory(entry.id);
                      setQuery("");
                    }}
                    className={`shrink-0 rounded-lg px-3 py-2 text-left text-sm transition-colors pointer-coarse:min-h-11 ${
                      category === entry.id && !query
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-foreground hover:bg-muted"
                    }`}
                  >
                    {entry.label}
                  </button>
                ))}
              </div>
            </aside>
            <div className="min-h-0 overflow-y-auto p-5">
              <label className="relative mb-4 block pr-8">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Buscar modelos"
                  aria-label="Buscar modelos"
                  className="w-full rounded-xl border border-border bg-input py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                />
              </label>
              {visible.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  Nenhum modelo com “{query.trim()}”.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  {visible.map((entry) => {
                    const map = previews.get(entry.key)!;
                    return (
                      <div
                        key={entry.key}
                        className="group relative overflow-hidden rounded-2xl border border-border bg-card transition hover:border-primary/50 hover:shadow-[var(--shadow-soft)]"
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewKey(entry.key)}
                          className="block w-full text-left"
                          aria-label={`Ver o modelo ${entry.title}`}
                        >
                          <div className="h-28 bg-muted/40 p-3">
                            <MapThumbnail
                              nodes={map.nodes}
                              edges={map.edges}
                              className="h-full w-full"
                            />
                          </div>
                          <p className="truncate px-3 py-2.5 text-center text-sm font-medium">
                            {entry.title}
                          </p>
                        </button>
                        <div className="pointer-events-none absolute inset-x-0 top-0 hidden h-28 items-center justify-center gap-2 bg-card/70 backdrop-blur-[2px] group-hover:flex">
                          <button
                            type="button"
                            onClick={() => setPreviewKey(entry.key)}
                            className="pointer-events-auto rounded-lg bg-card px-3 py-1.5 text-xs font-semibold shadow-sm ring-1 ring-border hover:bg-muted"
                          >
                            Ver
                          </button>
                          <button
                            type="button"
                            onClick={() => onUse(entry)}
                            className="pointer-events-auto rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                          >
                            Usar modelo
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
