// "Ouvir resumo": a small player over the map that reads its summary aloud. It only reads the map
// (nodes and edges come in, nothing goes out), and it never moves the camera, because the
// position of the map is saved too.
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { Edge, Node } from "reactflow";
import { FileText, Pause, Play, RotateCcw, SkipBack, SkipForward, Square, X } from "lucide-react";
import type { MindNodeData } from "@/store/maps";
import { collapsedAncestors } from "@/features/editor/branches";
import { useThemePanel } from "@/features/editor/themeStore";
import { loadRate, RATES, saveRate } from "../rate";
import { buildMapSummary, minutesOf, type SummaryLine } from "../script";
import { browserSpeech, createSpeechPlayer } from "../speech";
import { wasDownloaded, withNaturalVoices } from "../naturalVoice";
import {
  deviceVoices,
  NATURAL_VOICES,
  loadVoicePreference,
  saveVoicePreference,
  type VoicePreference,
} from "../voices";
import { SpokenBalloon } from "./SpokenBalloon";

interface Props {
  nodes: Node<MindNodeData>[];
  edges: Edge[];
  onClose: () => void;
  /** Phones show one thing at the bottom of the screen at a time. */
  mobile?: boolean;
}

/** Dragging changes the nodes on every frame; the text only needs to follow once it settles. */
const SETTLE = 300;

/**
 * Buttons that can't be used now are marked with aria-disabled, never `disabled`: the browser
 * takes the focus away from a disabled button, back to the page, where the next Enter or Tab is a
 * shortcut of the map and creates a topic.
 */
const usable = (enabled: boolean, action: () => void) => ({
  "aria-disabled": !enabled,
  onClick: () => {
    if (enabled) action();
  },
});

const BUTTON =
  "grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-muted aria-disabled:cursor-default aria-disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:w-11";

const CHOICES: ({ label: string } & Partial<VoicePreference>)[] = [
  { label: "Mulher", gender: "female", device: false },
  { label: "Homem", gender: "male", device: false },
  { label: "Do aparelho", device: true },
];

const duration = (minutes: number) =>
  minutes < 1 ? "menos de 1 minuto" : `cerca de ${Math.round(minutes)} min`;

const sameText = (a: SummaryLine[], b: SummaryLine[]) =>
  a.length === b.length && a.every((line, index) => line.text === b[index].text);

export function AudioSummary({ nodes, edges, onClose, mobile = false }: Props) {
  const [engine] = useState(() => withNaturalVoices(browserSpeech()));
  const hasNatural = engine?.synth.getVoices().includes(NATURAL_VOICES.female) ?? false;
  const hasDevice = deviceVoices(engine?.synth.getVoices() ?? []).length > 0;
  const [player] = useState(() => createSpeechPlayer(engine, loadRate(), loadVoicePreference()));
  const { status, voice, index, rate, preference, natural, naturalFailed, progress } =
    useSyncExternalStore(player.subscribe, player.getState);
  const downloaded = wasDownloaded();
  const [showText, setShowText] = useState(false);
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const playRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const textId = useId();

  const latest = useRef({ nodes, edges });
  latest.current = { nodes, edges };

  const [current, setCurrent] = useState(() => buildMapSummary(nodes, edges));
  useEffect(() => {
    const timer = window.setTimeout(() => setCurrent(buildMapSummary(nodes, edges)), SETTLE);
    return () => window.clearTimeout(timer);
  }, [nodes, edges]);

  // While reading, the text is the one it started with, even if the map is edited meanwhile.
  const [started, setStarted] = useState<SummaryLine[]>([]);
  const reading = status === "playing" || status === "paused" || status === "error";
  const lines = reading ? started : current;
  const outdated = reading && !sameText(started, current);

  useEffect(() => {
    const detach = player.attach();
    // Only when it is already on the device: the first download waits for the tap.
    const first = buildMapSummary(latest.current.nodes, latest.current.edges)[0];
    if (first && wasDownloaded()) player.warmUp(first.text);
    const onHide = () => {
      if (document.visibilityState === "hidden") player.pause();
    };
    window.addEventListener("pagehide", player.stop);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", player.stop);
      document.removeEventListener("visibilitychange", onHide);
      detach();
    };
  }, [player]);

  const closeRequest = useRef(onClose);
  closeRequest.current = onClose;
  useEffect(() => {
    if (!mobile) return;
    useThemePanel.getState().close();
    return useThemePanel.subscribe((panel) => {
      if (panel.open) closeRequest.current();
    });
  }, [mobile]);

  useEffect(() => playRef.current?.focus({ preventScroll: true }), []);

  // Called straight from the tap: phones only allow speech that starts there.
  const start = useCallback(() => {
    const summary = buildMapSummary(latest.current.nodes, latest.current.edges);
    setStarted(summary);
    player.start(summary, (line) => latest.current.nodes.some((node) => node.id === line.nodeId));
  }, [player]);

  const choose = (next: VoicePreference) => {
    saveVoicePreference(next);
    player.setPreference(next);
  };

  const toggle = () => {
    if (status === "playing") player.pause();
    else if (status === "paused" || status === "error") player.resume();
    else start();
  };

  const close = () => {
    onClose();
    // Opened from the "⋯" menu, the item is gone; go back to the menu's button.
    const back =
      opener?.isConnected && opener !== document.body
        ? opener
        : document.querySelector<HTMLElement>('[aria-label="Mais ações"]');
    back?.focus({ preventScroll: true });
  };

  const spokenId = status === "playing" || status === "paused" ? lines[index]?.nodeId : undefined;
  // Inside a folded branch, the balloon to mark is the folded one the person can see.
  const visibleId = useMemo(
    () => spokenId && (collapsedAncestors(spokenId, nodes, edges).at(-1) ?? spokenId),
    [spokenId, nodes, edges],
  );

  // The open text follows the reading, scrolling only its own list.
  useEffect(() => {
    const list = textRef.current;
    const line = list?.querySelector<HTMLElement>("[aria-current]");
    if (list && line) list.scrollTop = line.offsetTop - list.clientHeight / 3;
  }, [index, reading, showText]);

  const silent = voice === "none";
  // The play button is gone then; without this the focus would fall back to the map's shortcuts.
  useEffect(() => {
    const lost = document.activeElement === document.body;
    if (silent && lost) closeRef.current?.focus({ preventScroll: true });
  }, [silent]);
  const empty = lines.length === 0;
  const message = empty
    ? "Escreva ideias no mapa para ouvir o resumo."
    : silent
      ? "Este navegador não oferece uma voz em português do próprio aparelho. Você pode ler o resumo abaixo."
      : voice === "loading"
        ? "Procurando uma voz em português…"
        : status === "error"
          ? "Não foi possível falar agora. Toque em continuar para tentar de novo."
          : status === "playing" && natural && progress !== null
            ? progress < 1 && !downloaded
              ? `Baixando a voz… ${Math.floor(progress * 100)}%`
              : "Preparando a voz…"
            : reading
              ? lines[index]?.text
              : status === "finished"
                ? "Fim do resumo."
                : `Pronto para ouvir o mapa inteiro: ${duration(minutesOf(lines, rate))}.`;
  const note = natural
    ? !downloaded && !reading
      ? "Na primeira vez, baixa a voz do Mindora (cerca de 25 MB). Depois ela fica no aparelho, e o texto não sai dele."
      : null
    : naturalFailed
      ? "Não foi possível usar a voz do Mindora agora. Esta é a do aparelho."
      : reading || silent
        ? null
        : `${voice === "other" ? "Voz em português de outro país. " : ""}Voz do próprio aparelho: o texto não sai dele.`;
  const playLabel =
    status === "playing"
      ? "Pausar"
      : status === "paused" || status === "error"
        ? "Continuar"
        : "Ouvir resumo";

  // Not a live region: a screen reader would talk over the summary.
  const statusLine = (
    <p className={`px-1 text-sm ${silent ? "" : "line-clamp-2 min-h-[2.5rem]"}`}>{message}</p>
  );

  return (
    <>
      {visibleId && <SpokenBalloon nodeId={visibleId} />}
      <section
        aria-label="Resumo em áudio"
        // The editor's shortcuts leave these keys alone (see its keydown handler).
        data-own-keys
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          close();
        }}
        className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-30 w-[min(480px,calc(100%-24px))] -translate-x-1/2 rounded-3xl border border-border bg-card/95 px-2 py-2 sm:px-3 text-card-foreground shadow-[var(--shadow-soft)] backdrop-blur"
      >
        {silent && statusLine}
        {(showText || silent) && !empty && (
          <div
            id={textId}
            ref={textRef}
            tabIndex={0}
            role="group"
            aria-label="Texto do resumo"
            className="relative mb-2 max-h-[35dvh] overflow-y-auto border-b border-border pb-2 text-sm leading-relaxed"
          >
            {lines.map((line, position) => (
              <p
                key={position}
                aria-current={reading && position === index ? "true" : undefined}
                className={`rounded-lg px-2 py-1 ${reading && position === index ? "bg-primary/10 font-medium" : ""}`}
              >
                {line.text}
              </p>
            ))}
          </div>
        )}
        {/* With the text open, the sentence is already marked there. */}
        {!silent && !(showText && reading && status !== "error" && progress === null) && statusLine}
        {outdated && (
          <button
            type="button"
            onClick={() => {
              start();
              // This button is about to go away; the focus stays in the player.
              playRef.current?.focus({ preventScroll: true });
            }}
            className="mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-primary/10 px-3 text-xs font-medium text-primary pointer-coarse:min-h-11"
          >
            <RotateCcw size={13} /> O mapa mudou. Recomeçar
          </button>
        )}

        <div className="mt-1 flex flex-wrap items-center justify-between">
          {!silent && (
            <>
              <button
                type="button"
                {...usable(reading && status !== "error" && index > 0, () => player.move(-1))}
                className={BUTTON}
                aria-label="Frase anterior"
                title="Frase anterior"
              >
                <SkipBack size={16} />
              </button>
              <button
                ref={playRef}
                type="button"
                {...usable(!empty, toggle)}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground hover:brightness-95 aria-disabled:cursor-default aria-disabled:opacity-40"
                aria-label={playLabel}
                title={playLabel}
              >
                {status === "playing" ? <Pause size={18} /> : <Play size={18} />}
              </button>
              <button
                type="button"
                {...usable(reading && status !== "error" && index < lines.length - 1, () =>
                  player.move(1),
                )}
                className={BUTTON}
                aria-label="Próxima frase"
                title="Próxima frase"
              >
                <SkipForward size={16} />
              </button>
              <button
                type="button"
                {...usable(reading, player.stop)}
                className={BUTTON}
                aria-label="Parar"
                title="Parar"
              >
                <Square size={15} />
              </button>
              <select
                value={rate}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  saveRate(next);
                  player.setRate(next);
                }}
                aria-label="Velocidade da fala"
                title="Velocidade da fala"
                className="h-9 w-12 shrink-0 appearance-none rounded-full border border-border bg-card text-center text-xs [text-align-last:center] pointer-coarse:h-11"
              >
                {RATES.map((option) => (
                  <option key={option} value={option}>
                    {String(option).replace(".", ",")}×
                  </option>
                ))}
              </select>
              <button
                type="button"
                {...usable(!empty, () => setShowText((value) => !value))}
                aria-expanded={showText}
                aria-controls={showText ? textId : undefined}
                className={`${BUTTON} ${showText ? "bg-muted" : ""}`}
                aria-label="Ver texto do resumo"
                title="Ver texto do resumo"
              >
                <FileText size={16} />
              </button>
            </>
          )}
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            className={`${BUTTON} ml-auto`}
            aria-label="Fechar resumo em áudio"
            title="Fechar"
          >
            <X size={16} />
          </button>
        </div>
        {hasNatural && (
          <div
            role="group"
            aria-label="Voz"
            className="mx-1 mt-1 inline-flex rounded-full bg-muted p-0.5 text-xs"
          >
            {CHOICES.filter((choice) => !choice.device || preference.device || hasDevice).map(
              ({ label, ...choice }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => choose({ ...preference, ...choice })}
                  aria-pressed={
                    choice.device === preference.device &&
                    (choice.device || choice.gender === preference.gender)
                  }
                  className="min-h-8 rounded-full px-3 aria-pressed:bg-card aria-pressed:font-medium aria-pressed:shadow-sm pointer-coarse:min-h-11"
                >
                  {label}
                </button>
              ),
            )}
          </div>
        )}
        {note && <p className="px-1 pt-1 text-[11px] leading-snug text-muted-foreground">{note}</p>}
      </section>
    </>
  );
}
