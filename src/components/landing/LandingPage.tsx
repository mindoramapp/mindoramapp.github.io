// The landing as one scene: a night of study, from dusk to dawn. The student's glasses open it; a
// line of light leaves their cloud and runs down the page like a mind map (LinhaDeLuz); the same
// hills hold the app at night and the invitation at dawn. Styles: "Landing scene" in styles.css.
import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import "@fontsource/fraunces/latin-400.css";
import "@fontsource/fraunces/latin-600.css";
import "@fontsource-variable/space-grotesk";
import { ArrowRight, ChevronRight } from "lucide-react";
import { InstallAppButton } from "@/features/pwa/InstallInvitation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/store/auth";
import { CeuVivo } from "./CeuVivo";
import { LinhaDeLuz } from "./LinhaDeLuz";
import { useCena, useLuzNaBorda } from "./useCena";
import retrato from "@/assets/landing/estudante-visor.webp";
import passo1 from "@/assets/landing/passo1-novo-mapa.webp";
import passo2 from "@/assets/landing/passo2-ramos.webp";
import passo3 from "@/assets/landing/passo3-revisao.webp";
import vitrineComputador from "@/assets/landing/vitrine-computador.webp";
import vitrineCelular from "@/assets/landing/vitrine-celular.webp";
// Mood images generated with Gemini from the prompts in divulgacao/referencias/PROMPTS_GEMINI.md.
import revisaoEstudante from "@/assets/landing/revisao-estudante.webp";
import ceuClaro from "@/assets/landing/ceu-claro.webp";
import ceuNoturno from "@/assets/landing/ceu-noturno.webp";
// The hills of ceu-noturno, cut out so the laptop can rise from behind them; the dawn copy has the
// same outline in the morning light.
import colinasNoite from "@/assets/landing/colinas-noite.webp";
import colinasAmanhecer from "@/assets/landing/colinas-amanhecer.webp";

// Real screenshots of the app (demo account), taken by divulgacao/ferramentas/capturar_telas.mjs.
const steps = [
  {
    title: "Escreva a ideia central",
    body: "Comece em branco ou por um modelo de estudo, brainstorm ou projeto.",
    image: passo1,
    alt: "Diálogo Novo mapa do Mindora com o nome Revolução Francesa e o modelo Estudo escolhido.",
  },
  {
    title: "Puxe os ramos",
    body: "Tab cria um filho, Enter cria um irmão. No celular, um toque em “+ Filho”.",
    image: passo2,
    alt: "Mapa Fotossíntese com os ramos O que é, Onde acontece e Fases, e Fases com dois sub-ramos.",
  },
  {
    title: "Revise e compartilhe",
    body: "Estude o mapa com cartões de revisão ou exporte em imagem ou texto.",
    image: passo3,
    alt: "Cartão de revisão Fotossíntese mostrando os cinco subtópicos e os botões Não lembrei, Com dificuldade e Lembrei.",
  },
];

const features = [
  {
    title: "Árvore ou grafo",
    body: "Organização automática em árvore, ou posições livres com conexões entre ramos.",
  },
  {
    title: "Modo revisão",
    body: "Cada ramo vira um cartão de estudo, com revisão espaçada e o domínio do mapa em %.",
  },
  {
    title: "Submapas",
    body: "Aprofunde um tema num mapa próprio sem poluir o panorama principal.",
  },
  {
    title: "Pastas e favoritos",
    body: "Separe mapas por assunto e deixe os mais usados a um clique.",
  },
  {
    title: "Exportação",
    body: "PNG, SVG, Markdown ou JSON para backup e para levar a outra conta.",
  },
  {
    title: "No celular também",
    body: "Instale como app, edite com toque e continue de onde parou. Tudo é salvo sozinho.",
  },
];

// Stars of the constellation in ceu-noturno.webp (pixels of the 1024 × 439 image). The line of
// light reaches the one marked "entrada"; the laptop's branch leaves from "ramo".
const STARS = [
  [445, 259],
  [513, 175],
  [556, 228],
  [622, 260],
  [692, 136],
  [725, 184],
  [792, 215],
  [849, 320],
  [876, 226],
  [782, 130],
] as const;

// Points of the little map that drifts across the lenses (in a 312 × 113 strip).
const LENS_POINTS = [
  [14, 38],
  [44, 70],
  [70, 30],
  [98, 58],
  [126, 26],
  [150, 78],
  [178, 44],
  [206, 64],
  [232, 22],
  [258, 52],
  [286, 36],
  [302, 80],
] as const;
const LENS_COLORS = ["#5ea8ff", "#c9d6ff", "#00b1c4", "#ffa27a"];

const PHRASE = "Você lê hoje, esquece amanhã. O Mindora traz de volta na hora certa.";
const PHRASE_WORDS = PHRASE.split(" ");

const scrollToId = (id: string) => {
  if (typeof document === "undefined") return;
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
};

/** Where a signed-in visitor continues: their maps, or the invite screen if not activated yet. */
function useAppDestination() {
  const user = useAuth((state) => state.user);
  if (!user) return null;
  return user.role === "superadmin" || user.accessGranted ? "/dashboard" : "/activate";
}

/** Only the manual preference turns the scene still (localStorage "mindora-perf" = "lite"): the
 * automatic lite mode would cut it on most notebooks, and the page measures itself instead
 * (useCena adds .cena-leve when scrolling runs slow). */
function readStill() {
  try {
    return window.localStorage.getItem("mindora-perf") === "lite";
  } catch {
    return false;
  }
}

function LogoMindora({ className = "" }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2f6fe0" />
          <stop offset="1" stopColor="#00a9c7" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill={`url(#${id})`} />
      <g
        transform="translate(112 112) scale(12)"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 18V5" />
        <path d="M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4" />
        <path d="M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5" />
        <path d="M17.997 5.125a4 4 0 0 1 2.526 5.77" />
        <path d="M18 18a4 4 0 0 0 2-7.464" />
        <path d="M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517" />
        <path d="M6 18a4 4 0 0 1-2-7.464" />
        <path d="M6.003 5.125a4 4 0 0 0-2.526 5.77" />
      </g>
    </svg>
  );
}

/** The logo forms in the middle and flies to the header, once per visit, in 1.2 s at most. Any
 * click, key or scroll ends it at once. */
function LogoIntro({ still }: { still: boolean }) {
  const [show, setShow] = useState(() => {
    if (typeof window === "undefined" || still) return false;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    try {
      return !window.sessionStorage.getItem("mindora-intro");
    } catch {
      return false;
    }
  });
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!show) return;
    try {
      window.sessionStorage.setItem("mindora-intro", "1");
    } catch {
      // Without storage the intro may play again on the next visit; nothing else changes.
    }
    const root = document.documentElement;
    root.classList.add("cena-intro-ativa");
    const end = () => setShow(false);
    const fly = window.setTimeout(() => {
      const logo = ref.current;
      const target = document.querySelector("[data-cab-logo]");
      if (!logo || !target) return end();
      const a = logo.getBoundingClientRect();
      const b = target.getBoundingClientRect();
      logo.style.transform = `translate(${(b.left + b.width / 2 - (a.left + a.width / 2)).toFixed(1)}px, ${(b.top + b.height / 2 - (a.top + a.height / 2)).toFixed(1)}px) scale(${(b.width / a.width).toFixed(3)})`;
      logo.classList.add("voa");
    }, 420);
    const done = window.setTimeout(end, 1200);
    const events = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;
    events.forEach((name) => window.addEventListener(name, end, { passive: true, once: true }));
    return () => {
      window.clearTimeout(fly);
      window.clearTimeout(done);
      events.forEach((name) => window.removeEventListener(name, end));
      root.classList.remove("cena-intro-ativa");
    };
  }, [show]);

  if (!show) return null;
  return (
    <div className="cena-intro" aria-hidden="true">
      <div ref={ref} className="cena-intro__logo">
        <LogoMindora />
      </div>
    </div>
  );
}

/** Words that rise one after another (45 ms apart). The accent words get the coral. */
function RisingTitle({ text, accent, as: Tag }: { text: string; accent: string; as: "h1" | "h2" }) {
  const [before, after] = text.split(accent);
  let i = 0;
  const words = (part: string, lit = false) =>
    part
      .split(/(\s+)/)
      .filter(Boolean)
      .map((word, k) =>
        /^\s+$/.test(word) ? (
          word
        ) : (
          <span
            key={`${lit}-${k}`}
            className="cena-sobe"
            style={{ "--i": i++ } as React.CSSProperties}
          >
            {word}
          </span>
        ),
      );
  return (
    <Tag aria-label={text}>
      <span aria-hidden="true">
        {words(before)}
        <span className="cena-acesa">{words(accent, true)}</span>
        {words(after)}
      </span>
    </Tag>
  );
}

function LensStrip() {
  const lines = LENS_POINTS.slice(0, -1).flatMap(([x1, y1], i) => {
    const [x2, y2] = LENS_POINTS[i + 1];
    const extra = i % 3 === 0 ? LENS_POINTS[i + 2] : undefined;
    return [
      <line
        key={`a${i}`}
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke="#9cc8ff"
        strokeWidth=".8"
        opacity=".55"
      />,
      ...(extra
        ? [
            <line
              key={`b${i}`}
              x1={x1}
              y1={y1}
              x2={extra[0]}
              y2={extra[1]}
              stroke="#9cc8ff"
              strokeWidth=".6"
              opacity=".3"
            />,
          ]
        : []),
    ];
  });
  const strip = (
    <svg viewBox="0 0 312 113" preserveAspectRatio="none">
      {lines}
      {LENS_POINTS.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 4 === 0 ? 2.6 : 1.8} fill={LENS_COLORS[i % 4]} />
      ))}
    </svg>
  );
  // Two copies side by side sliding to -50%: the seam never shows.
  return (
    <div className="cena-lente" aria-hidden="true">
      <div className="cena-lente__faixa">
        {strip}
        {strip}
      </div>
    </div>
  );
}

export function LandingPage() {
  const appDestination = useAppDestination();
  const [still] = useState(readStill);
  const pageRef = useRef<HTMLDivElement>(null);
  const mistRef = useRef<HTMLCanvasElement>(null);
  const featuresRef = useRef<HTMLDivElement>(null);
  useCena(pageRef, still);
  useLuzNaBorda(featuresRef);

  const primaryCta = appDestination ?? "/register";

  return (
    <div ref={pageRef} data-cena className={`cena${still ? " cena-parada" : ""}`}>
      <CeuVivo mistRef={mistRef} still={still} />
      <div className="cena-estrelas" aria-hidden="true" />
      <LinhaDeLuz still={still} />
      <LogoIntro still={still} />

      {/* The header floats over the scene and keeps the dark tokens on both themes. */}
      <header className="cena-cab dark" data-cab data-fase="entardecer">
        <button
          type="button"
          onClick={() => scrollToId("top")}
          className="cena-marca"
          aria-label="Mindora — início"
        >
          <span data-cab-logo className="cena-marca__logo">
            <LogoMindora />
          </span>
          <span className="hidden min-[420px]:inline">Mindora</span>
        </button>
        <nav className="cena-cab__nav" aria-label="Seções">
          <button type="button" onClick={() => scrollToId("app")}>
            O app
          </button>
          <button type="button" onClick={() => scrollToId("como-funciona")}>
            Como funciona
          </button>
          <button type="button" onClick={() => scrollToId("recursos")}>
            Recursos
          </button>
        </nav>
        <div className="flex shrink-0 items-center gap-1.5">
          <InstallAppButton />
          <ThemeToggle compact />
          {appDestination ? (
            <Link to={appDestination} className="cena-pilula cena-pilula--coral cena-pilula--cab">
              Meus mapas
              <ChevronRight size={16} />
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="cena-pilula cena-pilula--vidro cena-pilula--cab hidden sm:inline-flex"
              >
                Entrar
              </Link>
              <Link to="/register" className="cena-pilula cena-pilula--coral cena-pilula--cab">
                Criar conta
              </Link>
            </>
          )}
        </div>
      </header>

      <main id="top">
        {/* Dusk. Three planes: the living sky far away, the student in the middle, a mist in front. */}
        <section className="cena-abertura" data-ceu="abertura">
          <div className="cena-retrato" data-cena-retrato data-paralaxe="0.18">
            <img
              src={retrato}
              width={768}
              height={1024}
              alt="Estudante com óculos futuristas; nas lentes aparece um mapa de ideias conectadas, e uma nuvem sai pela lateral dos óculos."
              fetchPriority="high"
              decoding="async"
              draggable={false}
            />
            <div className="cena-retrato__luz" aria-hidden="true" />
            <LensStrip />
            {["#ffa27a", "#ffc6b0", "#b48cff", "#5ea8ff"].map((color, i) => (
              <span
                key={color}
                className="cena-escape"
                aria-hidden="true"
                style={{
                  color,
                  animationDelay: `${i * 2.5}s`,
                  top: `${((440 + (i % 2) * 14 - (i === 2 ? 24 : 0)) / 1024) * 100}%`,
                }}
              />
            ))}
          </div>
          <canvas ref={mistRef} className="cena-nevoa" aria-hidden="true" data-paralaxe="-0.12" />
          <div className="cena-abertura__texto">
            <div>
              <RisingTitle as="h1" text="Ideias que você não esquece." accent="não esquece" />
              <p className="cena-lead">
                Monte o mapa mental do conteúdo em minutos e revise com cartões que voltam na hora
                certa. No computador ou no celular, grátis para começar.
              </p>
              <div className="cena-botoes">
                <Link to={primaryCta} className="cena-pilula cena-pilula--coral">
                  {appDestination ? "Abrir meus mapas" : "Começar grátis"}
                  <ArrowRight size={16} />
                </Link>
                <button
                  type="button"
                  onClick={() => scrollToId("como-funciona")}
                  className="cena-pilula cena-pilula--vidro"
                >
                  Como funciona
                  <ChevronRight size={16} />
                </button>
              </div>
              {!appDestination && (
                <p className="cena-ja-tem">
                  Já tem conta? <Link to="/login">Entrar</Link>
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Night falls on the place: the laptop rises from behind the hills, lit by the map. */}
        <section id="app" className="cena-lugar">
          <div className="cena-bloco cena-lugar__titulo" data-entra>
            <h2>
              Seu conteúdo, <span className="cena-acesa">em um mapa só</span>.
            </h2>
            <p className="cena-lead">
              Fotossíntese inteira numa tela: no computador para montar, no celular para revisar.
            </p>
          </div>
          <div className="cena-paisagem" data-ceu="noite" data-prog data-entra>
            <img
              className="cena-paisagem__ceu"
              src={ceuNoturno}
              width={1024}
              height={439}
              alt=""
              decoding="async"
            />
            <div className="cena-app">
              <span className="cena-alvo" data-ramo-de="estrela" aria-hidden="true" />
              <div className="cena-app__brilho" aria-hidden="true" />
              <div className="cena-tela">
                <img
                  src={vitrineComputador}
                  alt="Editor do Mindora no computador com o mapa Fotossíntese (Enem) organizado em árvore: O que é, Onde acontece, Fases, Equação e Fatores."
                  width={1600}
                  height={1000}
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div className="cena-app__base" aria-hidden="true" />
              <div className="cena-celular">
                <img
                  src={vitrineCelular}
                  alt="O mesmo mapa no celular, com a barra de ferramentas e o botão + Filho."
                  width={600}
                  height={1298}
                  loading="lazy"
                  decoding="async"
                />
              </div>
            </div>
            <img
              className="cena-paisagem__colinas"
              src={colinasNoite}
              width={1024}
              height={67}
              alt=""
              decoding="async"
            />
            <div className="cena-paisagem__reflexo" aria-hidden="true" />
            {STARS.map(([x, y], i) => (
              <span
                key={i}
                className="cena-estrela"
                aria-hidden="true"
                style={{ "--x": x / 1024, "--y": y / 439, "--i": i } as React.CSSProperties}
                {...(i === 9 ? { "data-trilha": 1 } : {})}
                {...(i === 1 ? { "data-ancora": "estrela" } : {})}
              />
            ))}
          </div>
        </section>

        {/* Night: the map grows, step by step, along the line. */}
        <section id="como-funciona" className="cena-passos">
          <div className="cena-bloco" data-entra>
            <h2 className="cena-passos__titulo">
              Do primeiro balão ao mapa pronto em <span className="cena-acesa">três passos</span>.
            </h2>
          </div>
          <ol className="cena-bloco cena-passos__lista">
            {steps.map((step, index) => (
              <li key={step.title} className={`cena-passo cena-passo--${index + 1}`} data-entra>
                <div className="cena-passo__texto">
                  <span className="cena-passo__no" data-trilha={index + 2} aria-hidden="true">
                    {index + 1}
                  </span>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
                <div className="cena-passo__tela">
                  <img
                    src={step.image}
                    alt={step.alt}
                    width={960}
                    height={600}
                    loading="lazy"
                    decoding="async"
                  />
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* The sentence lights up word by word while it is read. */}
        <section className="cena-frase" aria-label={PHRASE}>
          <p className="cena-bloco" data-ler aria-hidden="true">
            <span className="cena-frase__no" data-trilha={5} />
            <span className="cena-frase__texto">
              {PHRASE_WORDS.map((word, i) => (
                <span key={i}>
                  {/* "hora certa." takes the coral once read. */}
                  <span
                    className={i >= PHRASE_WORDS.length - 2 ? "palavra palavra--acesa" : "palavra"}
                  >
                    {word}
                  </span>{" "}
                </span>
              ))}
            </span>
          </p>
        </section>

        {/* Deep night: each branch reviewed becomes a star that stays lit. */}
        <section id="modo-revisao" className="cena-revisao">
          <div className="cena-revisao__arte" data-entra>
            <img
              src={revisaoEstudante}
              alt="A estudante de óculos olha para o celular, de onde sobem cartões de estudo luminosos ligados por linhas de luz."
              width={1024}
              height={576}
              loading="lazy"
              decoding="async"
            />
          </div>
          <div className="cena-bloco cena-revisao__texto" data-entra>
            <span className="cena-revisao__no" data-trilha={6} aria-hidden="true" />
            <h2>
              Seu mapa vira <span className="cena-acesa">cartão de revisão</span>.
            </h2>
            <ul>
              {[
                "Cada ramo do mapa vira um cartão, sem você digitar nada de novo.",
                "Espaço mostra a resposta; 1, 2 ou 3 dizem o quanto você lembrou.",
                "O app marca a próxima revisão e mostra o quanto do mapa você já domina.",
              ].map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <Link to={primaryCta} className="cena-pilula cena-pilula--coral">
              {appDestination ? "Revisar meus mapas" : "Experimentar grátis"}
              <ArrowRight size={16} />
            </Link>
          </div>
        </section>

        {/* Small hours: the whole constellation, calm. Each feature is a node of the map. */}
        <section id="recursos" className="cena-recursos">
          <div className="cena-bloco cena-recursos__cabeca" data-entra>
            <h2>
              O essencial à vista, o resto <span className="cena-acesa">a um clique</span>.
            </h2>
            <span
              className="cena-recursos__no"
              data-trilha={7}
              data-ancora="recursos"
              aria-hidden="true"
            />
          </div>
          <div ref={featuresRef} className="cena-bloco cena-recursos__mapa">
            {features.map((feature, index) => (
              <article
                key={feature.title}
                className={`cena-no cena-no--${index + 1}`}
                data-entra
                style={{ "--i": index } as React.CSSProperties}
              >
                <span className="cena-no__ponto" data-ramo-de="recursos" aria-hidden="true" />
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      {/* Dawn on the same hills. What was reviewed is still lit in the morning sky. */}
      <footer className="cena-final" data-ceu="amanhecer">
        <div className="cena-bloco cena-final__convite" data-entra>
          <span className="cena-final__no" data-trilha={8} aria-hidden="true" />
          <h2>
            Crie sua conta e monte o primeiro mapa <span className="cena-acesa">hoje</span>.
          </h2>
          <p className="cena-lead">
            É grátis para começar, no plano Free. Crie a conta, confirme o e-mail e pronto: você já
            monta o primeiro mapa.
          </p>
          <div className="cena-botoes">
            <Link to={primaryCta} className="cena-pilula cena-pilula--coral">
              {appDestination ? "Abrir meus mapas" : "Criar conta grátis"}
              <ArrowRight size={16} />
            </Link>
            {!appDestination && (
              <Link to="/login" className="cena-pilula cena-pilula--clara">
                Já tenho conta
              </Link>
            )}
          </div>
        </div>
        <div className="cena-final__lugar" aria-hidden="true">
          <img
            className="cena-final__ceu"
            src={ceuClaro}
            width={1024}
            height={439}
            alt=""
            loading="lazy"
            decoding="async"
          />
          <img
            className="cena-final__colinas"
            src={colinasAmanhecer}
            width={1024}
            height={67}
            alt=""
            loading="lazy"
            decoding="async"
          />
        </div>
        <div className="cena-final__rodape">
          <div className="cena-bloco cena-final__linha">
            <div className="flex items-center gap-3">
              <LogoMindora className="h-10 w-10" />
              <div>
                <div className="text-sm font-semibold">Mindora</div>
                <div className="text-xs opacity-90">Mapas mentais para estudar e planejar</div>
              </div>
            </div>
            <ThemeToggle />
          </div>
        </div>
      </footer>
    </div>
  );
}
