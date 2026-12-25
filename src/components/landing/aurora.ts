// Northern lights over the last hills of the landing, in Mindora's colors. Every star lit makes
// them stronger and adds a color, the pointer bends them, and a new star sends a wave of light.
// Soft by nature, so a small canvas is enough. Runs only on screen, in a visible tab.
import { COMMON, createProgram } from "./webgl";

const AURORA = `${COMMON}
uniform vec2 uTela; uniform float uTempo; uniform float uForca; uniform vec2 uPonteiro; uniform vec3 uOnda;
void main(){
  vec2 uv=gl_FragCoord.xy/uTela; float prop=uTela.x/uTela.y; float x=uv.x*prop; float y=uv.y; float t=uTempo*.06;
  vec3 luz=vec3(0.);
  float curva=.07*uPonteiro.y*exp(-pow((x-uPonteiro.x*prop)*1.8,2.));
  for(int i=0;i<3;i++){
    float k=float(i);
    float serpente=fbm(vec2(x*.9+k*4.3+t*.5,t*.45+k*2.1));
    float base=.27+.12*k+.34*(serpente-.5)+.055*sin(x*(2.3+k*.7)+serpente*7.+t*1.6+k*2.)+curva*(1.-.25*k);
    float d=y-base;
    float dobra=fbm(vec2(x*2.2+k*7.+t,t*.4));
    float fino=ruido(vec2(x*(26.+7.*k)+dobra*16.,t*2.6+k*5.));
    float largo=ruido(vec2(x*7.+dobra*9.,t*1.4+k*3.));
    float raios=.16+.5*fino*fino+.75*largo*largo;
    float trecho=passo(.3,.6,fbm(vec2(x*.8-t*.7+k*3.1,k*9.+t*.25)));
    // Sharp below, fading upwards; the brighter the ray, the higher it goes.
    float cortina=passo(-.02,.03,d)*exp(-max(d,0.)*(7.6-k*.9-2.6*largo))*raios*(.25+.75*trecho)*1.35;
    float alto=passo(.02,.34,d);
    vec3 baixo=k<.5?vec3(.05,.86,.78):(k<1.5?vec3(.34,.62,1.):vec3(1.,.58,.45));
    vec3 cima=k<.5?vec3(.25,.42,.98):(k<1.5?vec3(.68,.42,1.):vec3(.82,.36,.85));
    float peso=k<.5?.55+.45*uForca:(k<1.5?.25+.85*uForca:1.05*passo(.35,1.,uForca));
    luz+=mix(baixo,cima,alto)*cortina*peso;
  }
  luz*=.62+.5*uForca;
  // The wave of the last star lit: a ring that opens and fades.
  float raio=distance(vec2(x,y),vec2(uOnda.x*prop,uOnda.y));
  float anel=exp(-pow((raio-uOnda.z*.75)*9.,2.))*exp(-uOnda.z*2.4);
  luz*=1.+1.6*anel; luz+=vec3(.32,.36,.7)*anel*.35;
  luz*=1.-passo(.55,.93,y);
  // A thread of day behind the hills.
  luz+=vec3(.95,.47,.32)*exp(-pow((y-.09)/.05,2.))*.6+vec3(.42,.25,.55)*exp(-pow((y-.12)/.09,2.))*.34;
  luz=1.-exp(-luz*1.25);
  luz+=(hash(gl_FragCoord.xy+fract(uTempo))-.5)/255.;
  luz=max(luz,0.);
  gl_FragColor=vec4(luz,max(luz.r,max(luz.g,luz.b))*.85);
}`;

export interface Aurora {
  /** From 0 (nobody touched the sky) to 1 (the constellation is complete). */
  strength: (value: number) => void;
  /** Light spreads from here (0 to 1, from the top left of the canvas). */
  wave: (x: number, y: number) => void;
  /** Where the pointer is, or null when it leaves. */
  pointer: (x: number | null) => void;
  stop: () => void;
}

/** Null without WebGL: the page keeps its CSS gradient. */
export function startAurora(canvas: HTMLCanvasElement, still: boolean): Aurora | null {
  const program = createProgram(canvas, AURORA, true);
  if (!program) return null;
  const { gl, u } = program;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const where = {
    size: u("uTela"),
    time: u("uTempo"),
    strength: u("uForca"),
    pointer: u("uPonteiro"),
    wave: u("uOnda"),
  };
  let frame = 0;
  let last = 0;
  let time = 40;
  let onScreen = false;
  const strength = { now: 0, to: 0 };
  const pointer = { x: 0.5, now: 0, to: 0 };
  const wave = { x: 0.5, y: 0.5, age: 9 };
  const quiet = () => still || reduce.matches;

  const draw = () => {
    gl.uniform2f(where.size, canvas.width, canvas.height);
    gl.uniform1f(where.time, time);
    gl.uniform1f(where.strength, strength.now);
    gl.uniform2f(where.pointer, pointer.x, pointer.now);
    gl.uniform3f(where.wave, wave.x, wave.y, wave.age);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    // ~24 fps, half of that when the page measured itself slow (see useCena).
    const gap = document.documentElement.classList.contains("cena-leve") ? 80 : 40;
    if (now - last < gap) return;
    const step = Math.min((now - last) / 1000, 0.1);
    last = now;
    time += step;
    wave.age += step;
    strength.now += (strength.to - strength.now) * Math.min(1, step * 2);
    pointer.now += (pointer.to - pointer.now) * Math.min(1, step * 3);
    draw();
  };
  const toggle = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (onScreen && !document.hidden && !quiet()) frame = requestAnimationFrame(loop);
    else draw();
  };
  const seen = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    toggle();
  });
  const resize = new ResizeObserver(() => {
    const scale = Math.min(0.4, 520 / Math.max(1, canvas.clientWidth));
    canvas.width = Math.max(2, Math.round(canvas.clientWidth * scale));
    canvas.height = Math.max(2, Math.round(canvas.clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    draw();
  });
  const lost = (event: Event) => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    canvas.hidden = true;
  };
  seen.observe(canvas);
  resize.observe(canvas);
  canvas.addEventListener("webglcontextlost", lost);
  document.addEventListener("visibilitychange", toggle);
  reduce.addEventListener("change", toggle);

  return {
    strength(value) {
      strength.to = value;
      if (!quiet()) return;
      strength.now = value;
      draw();
    },
    wave(x, y) {
      if (!quiet()) Object.assign(wave, { x, y: 1 - y, age: 0 });
    },
    pointer(x) {
      if (x !== null) pointer.x = x;
      pointer.to = x === null ? 0 : 1;
    },
    stop() {
      cancelAnimationFrame(frame);
      seen.disconnect();
      resize.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      document.removeEventListener("visibilitychange", toggle);
      reduce.removeEventListener("change", toggle);
    },
  };
}
