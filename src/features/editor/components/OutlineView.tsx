// The map as a list: the same topics, one per line, written like in a text editor. Enter makes
// the next line, Tab and Shift+Tab change the level, Alt+arrows move the line. Everything goes
// straight to the map.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  IndentDecrease,
  IndentIncrease,
  Plus,
  Square,
  StickyNote,
  Trash2,
} from "lucide-react";
import type { Edge, Node } from "reactflow";
import { isSafeNodeImage } from "@/lib/security";
import type { MindNodeData } from "@/store/maps";
import { isNodeIcon } from "../nodeIcons";
import { outlineRows, type OutlineRow } from "../outline";
import { toggleMark } from "../richText";
import { setTyping, takeTyping } from "../typingText";
import { RichLabel } from "./RichLabel";

export interface OutlineActions {
  select: (id: string) => void;
  patch: (id: string, patch: Partial<MindNodeData>) => void;
  /** Adds an empty line after this one (or as its first child); its id, or null at the limit. */
  add: (id: string, asChild: boolean) => string | null;
  indent: (id: string) => void;
  outdent: (id: string) => void;
  shift: (id: string, step: 1 | -1) => void;
  remove: (id: string) => void;
  /** Pasted lines become topics under this one. */
  pasteLines: (id: string, text: string) => void;
  undo: () => void;
  redo: () => void;
}

interface Props {
  nodes: Node<MindNodeData>[];
  edges: Edge[];
  /** Only this branch, when the map is focused on it. */
  topId: string | null;
  selectedId: string | null;
  actions: OutlineActions;
}

type Caret = "start" | "end" | "all";

interface RowProps {
  row: OutlineRow;
  editing: Caret | null;
  selected: boolean;
  tabbable: boolean;
  onEdit: (id: string, caret: Caret) => void;
  onLeave: (id: string, label: string) => void;
  onKey: (event: React.KeyboardEvent<HTMLTextAreaElement>, id: string, value: string) => boolean;
  onPasteLines: (id: string, text: string) => void;
  onFold: (id: string, folded: boolean) => void;
  onCheck: (id: string, checked: boolean) => void;
}

const TEXT = "block w-full min-w-0 whitespace-pre-wrap break-words text-left";

const Row = memo(function Row({
  row,
  editing,
  selected,
  tabbable,
  onEdit,
  onLeave,
  onKey,
  onPasteLines,
  onFold,
  onCheck,
}: RowProps) {
  const { id, data, depth } = row;
  const field = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(data.label);
  useEffect(() => setValue(data.label), [data.label, editing]);

  useLayoutEffect(() => {
    if (!editing || !field.current) return;
    const end = field.current.value.length;
    field.current.focus({ preventScroll: true });
    field.current.setSelectionRange(editing === "end" ? end : 0, editing === "start" ? 0 : end);
    field.current.scrollIntoView?.({ block: "nearest" });
  }, [editing]);

  // Grow with the text (browsers without `field-sizing: content`).
  useLayoutEffect(() => {
    if (!editing || !field.current) return;
    field.current.style.height = "auto";
    field.current.style.height = `${field.current.scrollHeight}px`;
  }, [editing, value]);

  const type = (text: string) => {
    setValue(text);
    setTyping({ id, label: text });
  };

  const size = data.isRoot ? "text-xl font-semibold" : "text-base";
  return (
    <div
      role="treeitem"
      aria-level={row.depth + 1}
      aria-posinset={row.position}
      aria-setsize={row.siblings}
      aria-expanded={row.children ? !data.collapsed : undefined}
      aria-selected={selected}
      data-row={id}
      // Deep maps stop stepping to the right, or a phone would have no room left for the text.
      style={{ paddingLeft: `calc(${Math.min(depth, 8)} * var(--outline-step))` }}
      className="group/row"
    >
      <div
        className={`flex items-start gap-1 rounded-lg py-0.5 pr-2 ${selected ? "bg-primary/10" : "hover:bg-muted/60"}`}
      >
        {row.children ? (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onFold(id, !data.collapsed)}
            aria-label={data.collapsed ? "Abrir ramo" : "Recolher ramo"}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:h-11"
          >
            {data.collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
          </button>
        ) : (
          <span
            aria-hidden
            className="grid h-8 w-8 shrink-0 place-items-center pointer-coarse:h-11"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" />
          </span>
        )}
        {data.kind === "checklist" && (
          <button
            type="button"
            tabIndex={-1}
            role="checkbox"
            aria-checked={Boolean(data.checked)}
            aria-label="Marcar como feito"
            onClick={() => onCheck(id, !data.checked)}
            className="grid h-8 w-7 shrink-0 place-items-center pointer-coarse:h-11 pointer-coarse:w-10"
          >
            {data.checked ? (
              <CheckSquare size={16} className="text-primary" />
            ) : (
              <Square size={16} className="text-muted-foreground" />
            )}
          </button>
        )}
        {isNodeIcon(data.icon) && (
          <span aria-hidden className="shrink-0 py-1 pointer-coarse:py-2.5">
            {data.icon}
          </span>
        )}
        {isSafeNodeImage(data.image) && (
          <img src={data.image} alt="" className="mt-1 h-6 w-8 shrink-0 rounded object-cover" />
        )}
        <div className={`min-w-0 flex-1 py-1 leading-6 pointer-coarse:py-2.5 ${size}`}>
          {editing ? (
            <textarea
              ref={field}
              value={value}
              rows={1}
              aria-label={`Texto do tópico${data.label ? `: ${data.label}` : " novo"}`}
              placeholder="Escreva aqui"
              onChange={(event) => type(event.target.value)}
              onBlur={() => onLeave(id, value)}
              onPaste={(event) => {
                const text = event.clipboardData.getData("text/plain");
                if (!/\S\s*\n\s*\S/.test(text)) return;
                event.preventDefault();
                onLeave(id, value);
                onPasteLines(id, text);
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
                const key = event.key.toLowerCase();
                const style =
                  (event.ctrlKey || event.metaKey) &&
                  (key === "b" ? "bold" : key === "i" ? "italic" : null);
                if (style && data.kind !== "code" && data.kind !== "link") {
                  event.preventDefault();
                  const input = event.currentTarget;
                  const next = toggleMark(value, input.selectionStart, input.selectionEnd, style);
                  type(next.value);
                  requestAnimationFrame(() => input.setSelectionRange(next.start, next.end));
                  return;
                }
                if (event.nativeEvent.isComposing) return;
                if (onKey(event, id, value)) event.preventDefault();
              }}
              className={`${TEXT} resize-none overflow-hidden bg-transparent outline-none [field-sizing:content]`}
            />
          ) : (
            <button
              type="button"
              tabIndex={tabbable ? 0 : -1}
              data-row-text
              onClick={() => onEdit(id, "end")}
              className={`${TEXT} cursor-text rounded outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                data.kind === "checklist" && data.checked ? "line-through opacity-60" : ""
              }`}
            >
              {data.label.trim() ? (
                <RichLabel text={data.label} />
              ) : (
                <span className="text-muted-foreground">Sem título</span>
              )}
            </button>
          )}
        </div>
        {data.note?.trim() && (
          <StickyNote
            size={14}
            className="mt-2.5 shrink-0 text-muted-foreground"
            aria-label="Tem anotações"
          />
        )}
      </div>
    </div>
  );
});

const lineOf = (list: HTMLElement | null, id: string) =>
  [...(list?.querySelectorAll<HTMLElement>("[data-row]") ?? [])].find(
    (line) => line.dataset.row === id,
  );

export function OutlineView({ nodes, edges, topId, selectedId, actions }: Props) {
  const rows = useMemo(() => outlineRows(nodes, edges, topId), [nodes, edges, topId]);
  const [editing, setEditing] = useState<{ id: string; caret: Caret } | null>(null);
  const list = useRef<HTMLDivElement>(null);

  // Leaving with Esc keeps the place in the list for the arrows.
  const returnTo = useRef<string | null>(null);
  useEffect(() => {
    if (editing || !returnTo.current) return;
    lineOf(list.current, returnTo.current)?.querySelector<HTMLElement>("[data-row-text]")?.focus();
    returnTo.current = null;
  }, [editing]);

  // Handlers read the latest values, so a row only draws again when it changes itself.
  const latest = useRef({ rows, actions, editing });
  latest.current = { rows, actions, editing };

  const [handlers] = useState(() => {
    const now = () => latest.current;
    const rowOf = (id: string) => now().rows.find((row) => row.id === id);
    const edit = (id: string, caret: Caret) => {
      now().actions.select(id);
      setEditing({ id, caret });
    };
    /** Writes the text in the map; true when the line was dropped for being empty. */
    const settle = (id: string, label: string, keepEmpty = false) => {
      takeTyping(id);
      const row = rowOf(id);
      if (!row) return false;
      const text = label.trim();
      if (!text && !keepEmpty) {
        const { note, image, isRoot } = row.data;
        if (!isRoot && !row.children && !note && !image) {
          now().actions.remove(id);
          return true;
        }
        now().actions.patch(id, { label: row.data.label.trim() || "Sem título" });
        return false;
      }
      if (text !== row.data.label) now().actions.patch(id, { label: text });
      return false;
    };
    const step = (id: string, by: 1 | -1, caret: Caret) => {
      const { rows } = now();
      const next = rows[rows.findIndex((row) => row.id === id) + by];
      if (next) edit(next.id, caret);
      return Boolean(next);
    };

    return {
      edit,
      leave: (id: string, label: string) => {
        // Only when the person went elsewhere: Enter and the arrows already saved the text.
        if (now().editing?.id !== id) return;
        setEditing(null);
        settle(id, label);
      },
      fold: (id: string, folded: boolean) =>
        now().actions.patch(id, { collapsed: folded || undefined }),
      check: (id: string, checked: boolean) => now().actions.patch(id, { checked }),
      pasteLines: (id: string, text: string) => now().actions.pasteLines(id, text),
      /** True when the key was used here, not by the text field. */
      key: (event: React.KeyboardEvent<HTMLTextAreaElement>, id: string, value: string) => {
        const { actions } = now();
        const field = event.currentTarget;
        const row = rowOf(id);
        if (!row) return false;
        const command = event.ctrlKey || event.metaKey;
        const atStart = field.selectionStart === 0 && field.selectionEnd === 0;
        const atEnd = field.selectionStart === value.length && field.selectionEnd === value.length;

        if (command && /^[zy]$/i.test(event.key)) {
          // While there is text to undo, the key belongs to the field.
          if (value !== row.data.label) return false;
          setEditing(null);
          if (event.shiftKey || event.key.toLowerCase() === "y") actions.redo();
          else actions.undo();
          return true;
        }
        if (event.key === "Enter" && !event.shiftKey) {
          // An empty line inside a branch: Enter steps out of it, as in any list.
          if (!value.trim() && !row.data.isRoot && !row.children) {
            if (row.depth > 1) actions.outdent(id);
            else field.blur();
            return true;
          }
          settle(id, value);
          const asChild =
            row.depth === 0 || (row.children > 0 && !row.data.collapsed && atEnd && !atStart);
          const added = actions.add(id, asChild);
          if (added) setEditing({ id: added, caret: "all" });
          return true;
        }
        if (event.key === "Tab") {
          settle(id, value, true);
          if (event.shiftKey) actions.outdent(id);
          else actions.indent(id);
          return true;
        }
        if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
          settle(id, value, true);
          actions.shift(id, event.key === "ArrowUp" ? -1 : 1);
          return true;
        }
        const alone = !event.shiftKey && !command && !event.altKey;
        if (alone && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
          const up = event.key === "ArrowUp";
          const beyond = up
            ? value.slice(0, field.selectionStart).includes("\n")
            : value.slice(field.selectionEnd).includes("\n");
          if (beyond || !step(id, up ? -1 : 1, "end")) return false;
          settle(id, value);
          return true;
        }
        if (event.key === "Backspace" && !value && !row.data.isRoot && !row.children) {
          step(id, -1, "end");
          takeTyping(id);
          actions.remove(id);
          return true;
        }
        if (event.key === "Escape") {
          takeTyping(id);
          setEditing(null);
          if (!row.data.label.trim()) settle(id, "");
          else returnTo.current = id;
          return true;
        }
        return false;
      },
    };
  });

  // Search and undo choose a line from outside: bring it into view.
  useEffect(() => {
    if (!selectedId) return;
    lineOf(list.current, selectedId)?.scrollIntoView?.({ block: "nearest" });
  }, [selectedId]);

  const active = rows.find((row) => row.id === (editing?.id ?? selectedId)) ?? null;
  const movable = Boolean(active && !active.data.isRoot && active.id !== topId);
  const tabbableId = active?.id ?? rows[0]?.id;

  const tools = [
    {
      label: "Novo tópico",
      hint: "Novo tópico (Enter)",
      icon: <Plus size={17} />,
      off: !active,
      run: (row: OutlineRow) => {
        const added = actions.add(row.id, row.depth === 0);
        if (added) setEditing({ id: added, caret: "all" });
      },
    },
    {
      label: "Voltar um nível",
      hint: "Voltar um nível (Shift+Tab)",
      icon: <IndentDecrease size={17} />,
      off: !movable || active!.depth < 2,
      run: (row: OutlineRow) => actions.outdent(row.id),
    },
    {
      label: "Avançar um nível",
      hint: "Avançar um nível (Tab)",
      icon: <IndentIncrease size={17} />,
      off: !movable || active!.position === 1,
      run: (row: OutlineRow) => actions.indent(row.id),
    },
    {
      label: "Subir",
      hint: "Subir (Alt+↑)",
      icon: <ArrowUp size={17} />,
      off: !movable || active!.position === 1,
      run: (row: OutlineRow) => actions.shift(row.id, -1),
    },
    {
      label: "Descer",
      hint: "Descer (Alt+↓)",
      icon: <ArrowDown size={17} />,
      off: !movable || active!.position === active!.siblings,
      run: (row: OutlineRow) => actions.shift(row.id, 1),
    },
    {
      label: "Excluir",
      hint: "Excluir este tópico e o que está abaixo dele",
      icon: <Trash2 size={17} />,
      off: !movable,
      run: (row: OutlineRow) => {
        setEditing(null);
        takeTyping(row.id);
        actions.remove(row.id);
      },
    },
  ];

  return (
    <div className="absolute inset-0 z-[6] overflow-y-auto bg-background [--outline-step:1.1rem] sm:[--outline-step:1.75rem]">
      <div className="mx-auto max-w-3xl px-2 pb-40 pt-16 sm:px-6 pointer-coarse:pt-20">
        {/* At the top, so a phone's keyboard never covers it. */}
        <div
          role="toolbar"
          aria-label="Ferramentas da lista"
          className="sticky top-16 z-10 mx-auto mb-3 flex w-fit items-center gap-0.5 rounded-full border border-border bg-card/95 p-1 shadow-[var(--shadow-soft)] backdrop-blur pointer-coarse:top-20"
        >
          {tools.map((tool) => (
            <button
              key={tool.label}
              type="button"
              aria-label={tool.label}
              title={tool.hint}
              disabled={tool.off}
              // The line being written keeps the focus (and the phone, its keyboard).
              onPointerDown={(event) => event.preventDefault()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => active && tool.run(active)}
              className="grid h-9 w-10 place-items-center rounded-full hover:bg-muted disabled:opacity-35 pointer-coarse:h-11 pointer-coarse:w-12"
            >
              {tool.icon}
            </button>
          ))}
        </div>
        <div
          ref={list}
          role="tree"
          aria-label="Tópicos do mapa"
          onKeyDown={(event) => {
            // With no line being written, the arrows walk through the list.
            const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
            if (!step || editing) return;
            const lines = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-row-text]")];
            const next = lines[lines.indexOf(event.target as HTMLElement) + step];
            if (!next) return;
            event.preventDefault();
            next.focus();
            actions.select(next.closest<HTMLElement>("[data-row]")!.dataset.row!);
          }}
        >
          {rows.map((row) => (
            <Row
              key={row.id}
              row={row}
              editing={editing?.id === row.id ? editing.caret : null}
              selected={row.id === selectedId}
              tabbable={row.id === tabbableId}
              onEdit={handlers.edit}
              onLeave={handlers.leave}
              onKey={handlers.key}
              onPasteLines={handlers.pasteLines}
              onFold={handlers.fold}
              onCheck={handlers.check}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
