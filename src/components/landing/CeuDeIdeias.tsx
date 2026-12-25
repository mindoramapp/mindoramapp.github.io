// The end of the landing: a sky to touch. Each tap lights a star tied to the nearest one, and with
// five the visitor has drawn a mind map before creating an account. Everything the taps do, the
// button does too (keyboard, screen readers).
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, RotateCcw, Sparkles } from "lucide-react";
import colinasNoite from "@/assets/landing/colinas-noite.webp";
import { startAurora, type Aurora } from "./aurora";
import { COMPLETE, LABELS, lightNext, lightStar, MAX_STARS, SPOTS, type Star } from "./constelacao";

const percent = (value: number) => `${(value * 100).toFixed(2)}%`;

const GHOST: Star[] = SPOTS.slice(0, COMPLETE).map(([x, y], index) => ({
  x,
  y,
  from: index ? 0 : null,
}));

function Constellation({ stars, ghost = false }: { stars: Star[]; ghost?: boolean }) {
  return (
    <div className={`cena-mapa${ghost ? " cena-mapa--esboco" : ""}`} aria-hidden="true">
      <svg>
        {stars.map((star, index) => {
          if (star.from === null) return null;
          const from = stars[star.from];
          return (
            <line
              key={index}
              pathLength={1}
              x1={percent(from.x)}
              y1={percent(from.y)}
              x2={percent(star.x)}
              y2={percent(star.y)}
              style={{ "--i": index } as React.CSSProperties}
            />
          );
        })}
      </svg>
      {stars.map((star, index) => (
        <span
          key={index}
          className={`cena-mapa__estrela${index ? "" : " cena-mapa__estrela--centro"}`}
          style={
            { left: percent(star.x), top: percent(star.y), "--i": index } as React.CSSProperties
          }
        >
          {!ghost && LABELS[index] && (
            <span
              className="cena-mapa__nome"
              data-lado={star.x < 0.14 ? "direita" : star.x > 0.86 ? "esquerda" : undefined}
            >
              {LABELS[index]}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

function messageFor(count: number): string {
  if (count === 0) return "Toque no céu. A primeira estrela é a sua ideia central.";
  if (count === 1) return "Essa é a ideia central. Agora, acenda os ramos em volta dela.";
  const left = COMPLETE - count;
  if (left > 0) return left === 1 ? "Falta só uma estrela." : `Faltam ${left} estrelas.`;
  return "Uma ideia central e seus ramos. No Mindora, cada ramo ainda vira cartão de revisão.";
}

export function CeuDeIdeias({
  still,
  to,
  callToAction,
}: {
  still: boolean;
  to: string;
  callToAction: string;
}) {
  const [stars, setStars] = useState<Star[]>([]);
  const placeRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const skyRef = useRef<HTMLDivElement>(null);
  const lightRef = useRef<HTMLButtonElement>(null);
  const aurora = useRef<Aurora | null>(null);
  const complete = stars.length >= COMPLETE;

  useEffect(() => {
    if (!canvasRef.current) return;
    aurora.current = startAurora(canvasRef.current, still);
    return () => aurora.current?.stop();
  }, [still]);

  const change = (next: Star[]) => {
    if (next === stars) return;
    setStars(next);
    aurora.current?.strength(Math.min(1, next.length / COMPLETE));
    const star = next.at(-1);
    const sky = skyRef.current?.getBoundingClientRect();
    const canvas = canvasRef.current?.getBoundingClientRect();
    if (!star || !sky || !canvas?.width) return;
    aurora.current?.wave(
      (sky.left + star.x * sky.width - canvas.left) / canvas.width,
      (sky.top + star.y * sky.height - canvas.top) / canvas.height,
    );
  };
  const size = () => {
    const box = skyRef.current?.getBoundingClientRect();
    return [box?.width || 1, box?.height || 1] as const;
  };

  return (
    <div
      ref={placeRef}
      className="cena-final__lugar"
      data-vivo
      onPointerMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        aurora.current?.pointer((event.clientX - box.left) / box.width);
      }}
      onPointerLeave={() => aurora.current?.pointer(null)}
    >
      <canvas ref={canvasRef} className="cena-aurora" aria-hidden="true" />
      <img
        className="cena-final__colinas"
        src={colinasNoite}
        width={1493}
        height={128}
        alt=""
        loading="lazy"
        decoding="async"
      />
      <div className="cena-bloco cena-final__chamada">
        <h3>{complete ? "Você acabou de montar um mapa." : "Desenhe sua primeira constelação"}</h3>
        <p aria-live="polite">{messageFor(stars.length)}</p>
      </div>
      <div
        ref={skyRef}
        className="cena-bloco cena-final__toque"
        data-cheio={stars.length >= MAX_STARS || undefined}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          change(
            lightStar(
              stars,
              (event.clientX - box.left) / (box.width || 1),
              (event.clientY - box.top) / (box.height || 1),
              box.width || 1,
              box.height || 1,
            ),
          );
        }}
      >
        {stars.length ? <Constellation stars={stars} /> : <Constellation stars={GHOST} ghost />}
      </div>
      <div className="cena-bloco cena-final__acoes">
        {complete && (
          <Link to={to} className="cena-pilula cena-pilula--coral">
            {callToAction}
            <ArrowRight size={16} />
          </Link>
        )}
        <button
          ref={lightRef}
          type="button"
          aria-disabled={stars.length >= MAX_STARS}
          onClick={() => change(lightNext(stars, ...size()))}
          className="cena-pilula cena-pilula--vidro"
        >
          <Sparkles size={16} />
          Acender uma estrela
        </button>
        {stars.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setStars([]);
              aurora.current?.strength(0);
              // This button is about to go away; the focus stays here.
              lightRef.current?.focus({ preventScroll: true });
            }}
            className="cena-pilula cena-pilula--vidro cena-pilula--so-icone"
            aria-label="Apagar e recomeçar"
            title="Apagar e recomeçar"
          >
            <RotateCcw size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
