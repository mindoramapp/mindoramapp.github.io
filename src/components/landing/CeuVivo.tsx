// The landing's living sky: one night of study, from dusk to the hour before dawn, drawn with WebGL noise.
// The sky canvas is as tall as the PAGE and scrolls with it, so scrolling never redraws it and each
// section always has the same sky behind it (text contrast is fixed). It ripples at ~15 fps, only
// while the page is still and visible. Without WebGL the page keeps a CSS gradient (.cena-sem-webgl).
// A second, small canvas is the mist in front of the hero portrait.
import { useEffect, useRef } from "react";
import { restingBox } from "./useCena";
import { COMMON, createProgram, createPulse } from "./webgl";

// uMarcos: hero bottom, night landscape top, night landscape bottom, top of the end (page px).
// uNuvem: where the cloud leaves the glasses (page px).
const SKY = `${COMMON}
uniform vec2 uTela; uniform vec2 uCss; uniform float uTempo; uniform vec4 uMarcos; uniform vec2 uNuvem;
void main(){
  vec2 px=vec2(gl_FragCoord.x,uTela.y-gl_FragCoord.y)/uTela*uCss;
  vec2 q=px/820.; float t=uTempo*.035;
  float corrente=fbm(q*vec2(.8,1.4)+vec2(t,-t*.5));
  float onda=fbm(q*vec2(1.4,2.)+corrente*1.8+vec2(-t*.6,t*.35));
  float y=px.y+(corrente-.5)*140.;
  float heroi=uMarcos.x;

  // Dusk: indigo, violet behind the student, coral plumes that continue the cloud of the glasses.
  vec3 indigo=vec3(.165,.165,.43), violeta=vec3(.35,.23,.47), coral=vec3(1.,.62,.48), rosa=vec3(.86,.48,.6);
  vec3 cor=mix(vec3(.12,.12,.36),indigo,passo(0.,heroi*.45,y));
  cor=mix(cor,violeta,passo(heroi*.4,heroi*1.05,y)*.85);
  vec2 dv=(px-uNuvem-vec2(330.,-40.))/vec2(520.,420.);
  float atras=exp(-dot(dv,dv)*1.4);
  cor=mix(cor,vec3(.48,.27,.58),atras*.8*(.7+.6*corrente));
  cor=mix(cor,vec3(.93,.5,.55),passo(.55,.75,onda)*atras*.55);
  vec2 dn=(px-uNuvem+vec2(150.,0.))/vec2(620.,230.);
  float perto=exp(-dot(dn,dn)*1.1);
  cor=mix(cor,vec3(.72,.42,.62),passo(.3,.62,onda+corrente*.25)*perto*.85);
  cor=mix(cor,coral,passo(.5,.78,onda+corrente*.2)*perto*.8);
  float base=passo(heroi*.5,heroi*.95,px.y)*(1.-passo(heroi*.95,uMarcos.y,px.y));
  float calmo=mix(.35,1.,passo(.25,.6,px.x/uCss.x));
  float fita=passo(.48,.7,onda);
  cor=mix(cor,rosa,fita*base*.55*calmo);
  cor=mix(cor,coral,passo(.58,.78,onda)*base*.4*calmo);

  // Nightfall, into the sky of the night landscape (#05080f at the top of that photo).
  vec3 noite=mix(vec3(.043,.07,.19),vec3(.02,.03,.06),passo(uMarcos.y-200.,uMarcos.z,y));
  noite+=vec3(.06,.03,.10)*fita*(1.-passo(uMarcos.y-300.,uMarcos.z,y));
  cor=mix(cor,noite,passo(heroi*.85,uMarcos.y,y));
  // Deep night, with violet ribbons drifting slowly; it lifts a little toward the small hours.
  float fechada=passo(uMarcos.y,uMarcos.z,px.y);
  vec3 funda=vec3(.024,.035,.059)+vec3(.05,.03,.09)*fita*.6;
  float madrugada=passo(mix(uMarcos.z,uMarcos.w,.55),uMarcos.w-200.,px.y);
  funda=mix(funda,vec3(.05,.07,.17)+vec3(.04,.03,.08)*fita,madrugada);
  cor=mix(cor,funda,fechada);
  // The last hour of the night: indigo and violet, dark enough for the northern lights (aurora.ts).
  float ultima=passo(uMarcos.w-250.,uMarcos.w+350.,y);
  vec3 fim=mix(vec3(.10,.09,.25),vec3(.045,.06,.15),passo(uMarcos.w+100.,uMarcos.w+900.,y));
  fim+=vec3(.05,.03,.09)*fita;
  cor=mix(cor,fim,ultima);
  cor+=(hash(gl_FragCoord.xy+fract(uTempo))-.5)/255.;
  gl_FragColor=vec4(cor,1.);
}`;

const MIST = `${COMMON}
uniform vec2 uTela; uniform float uTempo;
void main(){
  vec2 uv=gl_FragCoord.xy/uTela; float t=uTempo*.05;
  vec2 q=vec2(uv.x*3.2,uv.y*1.6);
  float f=fbm(q+vec2(t,-t*.3)+fbm(q*1.7-vec2(t*.6,0.))*1.2);
  float a=passo(.95,.05,uv.y)*passo(.35,.75,f);
  a=max(a,passo(.5,.12,uv.y)*.9);
  a*=passo(0.,.12,uv.y);
  vec3 cor=mix(vec3(.30,.20,.45),vec3(.95,.55,.50),passo(.55,.85,f)*passo(.0,.55,uv.y));
  cor=mix(cor,vec3(.16,.13,.36),passo(.5,0.,uv.y));
  gl_FragColor=vec4(cor*a,a);
}`;

const pageTop = (selector: string, edge: "top" | "bottom") => {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return 0;
  const box = restingBox(el);
  return edge === "top" ? box.top : box.top + box.height;
};

/**
 * Starts the sky and the mist. `still` (manual light mode) draws them once and never animates.
 * Returns a cleanup function.
 */
function startSky(sky: HTMLCanvasElement, mist: HTMLCanvasElement | null, still: boolean) {
  const root = document.documentElement;
  const skyGl = createProgram(sky, SKY, false, true);
  if (!skyGl) {
    root.classList.add("cena-sem-webgl");
    return () => root.classList.remove("cena-sem-webgl");
  }
  root.classList.remove("cena-sem-webgl");
  const mistGl = mist ? createProgram(mist, MIST, true) : null;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let last = 0;
  let time = 30;
  let scrolledAt = 0;

  const measure = () => {
    const width = root.clientWidth;
    const height = root.scrollHeight;
    sky.style.height = `${height}px`;
    // The sky is all soft: a fifth of the resolution is enough (the browser smooths the upscale).
    const scale = Math.min(0.2, 320 / width, 2048 / height);
    sky.width = Math.max(2, Math.round(width * scale));
    sky.height = Math.max(2, Math.round(height * scale));
    const { gl, u } = skyGl;
    gl.viewport(0, 0, sky.width, sky.height);
    gl.uniform2f(u("uTela"), sky.width, sky.height);
    gl.uniform2f(u("uCss"), width, height);
    const photo = document.querySelector<HTMLElement>("[data-cena-retrato]");
    if (photo) {
      const portrait = restingBox(photo);
      gl.uniform2f(
        u("uNuvem"),
        portrait.left + portrait.width * (70 / 768),
        portrait.top + portrait.height * (440 / 1024),
      );
    }
    gl.uniform4f(
      u("uMarcos"),
      pageTop("[data-ceu='abertura']", "bottom"),
      pageTop("[data-ceu='noite']", "top") - window.innerHeight * 0.25,
      pageTop("[data-ceu='noite']", "bottom"),
      pageTop("[data-ceu='fim']", "top"),
    );
    if (mist && mistGl) {
      mist.width = Math.max(2, Math.round(mist.clientWidth / 5));
      mist.height = Math.max(2, Math.round(mist.clientHeight / 5));
      mistGl.gl.viewport(0, 0, mist.width, mist.height);
      mistGl.gl.uniform2f(mistGl.u("uTela"), mist.width, mist.height);
    }
  };
  // The sky is as tall as the page, but only about a tenth of it is on screen. While it moves, just
  // that band is redrawn; when a scroll starts, all of it, so no edge between old and new shows.
  const draw = (everything = true) => {
    const { gl, u } = skyGl;
    const view = window.innerHeight;
    if (everything) gl.disable(gl.SCISSOR_TEST);
    else {
      const scale = sky.height / Math.max(1, root.scrollHeight);
      const top = Math.max(0, Math.floor((window.scrollY - view / 2) * scale));
      const rows = Math.ceil(view * 2 * scale);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, sky.height - top - rows, sky.width, rows);
    }
    gl.uniform1f(u("uTempo"), time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (mist && mistGl && (everything || mist.getBoundingClientRect().bottom > 0)) {
      mistGl.gl.uniform1f(mistGl.u("uTempo"), time);
      mistGl.gl.clear(mistGl.gl.COLOR_BUFFER_BIT);
      mistGl.gl.drawArrays(mistGl.gl.TRIANGLES, 0, 3);
    }
  };
  // ~15 fps: the motion is slow.
  const pulse = createPulse(
    () => 64,
    (now) => {
      const step = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (now - scrolledAt < 180) return; // still while the page scrolls
      time += step;
      draw(false);
    },
  );
  const toggle = () => {
    pulse.stop();
    if (!still && !document.hidden && !reduce.matches) pulse.start();
    else draw();
  };
  const onScroll = () => {
    const now = performance.now();
    if (pulse.running() && now - scrolledAt >= 180) draw();
    scrolledAt = now;
  };
  const resize = new ResizeObserver(() => {
    measure();
    draw();
  });
  resize.observe(document.body);
  measure();
  draw();
  toggle();
  root.classList.add("cena-webgl");
  const lost = (event: Event) => {
    event.preventDefault();
    pulse.stop();
    root.classList.remove("cena-webgl");
    root.classList.add("cena-sem-webgl");
  };
  sky.addEventListener("webglcontextlost", lost);
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("visibilitychange", toggle);
  reduce.addEventListener("change", toggle);
  return () => {
    pulse.stop();
    resize.disconnect();
    sky.removeEventListener("webglcontextlost", lost);
    window.removeEventListener("scroll", onScroll);
    document.removeEventListener("visibilitychange", toggle);
    reduce.removeEventListener("change", toggle);
    root.classList.remove("cena-webgl", "cena-sem-webgl");
  };
}

/** The page-tall sky plus the hero mist (rendered where `mistRef` points). */
export function CeuVivo({
  mistRef,
  still,
}: {
  mistRef: React.RefObject<HTMLCanvasElement | null>;
  still: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    return startSky(ref.current, mistRef.current, still);
  }, [mistRef, still]);
  return <canvas ref={ref} aria-hidden="true" className="cena-ceu" />;
}
