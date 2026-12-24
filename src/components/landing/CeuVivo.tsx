// The landing's living sky: one night of study, from dusk to dawn, drawn with WebGL noise.
// The sky canvas is as tall as the PAGE and scrolls with it, so scrolling never redraws it and each
// section always has the same sky behind it (text contrast is fixed). It ripples at ~15 fps, only
// while the page is still and visible. Without WebGL the page keeps a CSS gradient (.cena-sem-webgl).
// A second, small canvas is the mist in front of the hero portrait.
import { useEffect, useRef } from "react";
import { restingBox } from "./useCena";

const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";

const COMMON = `precision highp float;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ruido(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*ruido(p);p=p*2.02+vec2(13.1,7.7);a*=.5;}return s;}
float passo(float a,float b,float x){return smoothstep(0.,1.,clamp((x-a)/(b-a),0.,1.));}
`;

// uMarcos: hero bottom, night landscape top, night landscape bottom, dawn top (page px).
// uFim: dawn bottom (page height). uNuvem: where the cloud leaves the glasses (page px).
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
  // Dawn: light lavender, settling into the top of paisagem-amanhecer.webp (#afb6d3).
  float aurora=passo(uMarcos.w-150.,uMarcos.w+250.,y);
  vec3 manha=mix(vec3(.40,.38,.62),vec3(.83,.84,.92),passo(uMarcos.w,uMarcos.w+300.,y));
  manha=mix(manha,vec3(.686,.714,.827),passo(uMarcos.w+300.,uMarcos.w+900.,y));
  manha+=vec3(.02,.0,.03)*fita;
  cor=mix(cor,manha,aurora);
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

interface Program {
  gl: WebGLRenderingContext;
  u: (name: string) => WebGLUniformLocation | null;
}

function createProgram(canvas: HTMLCanvasElement, frag: string, alpha: boolean): Program | null {
  const gl = canvas.getContext("webgl", {
    alpha,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, frag],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  return { gl, u: (name) => gl.getUniformLocation(program, name) };
}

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
  const skyGl = createProgram(sky, SKY, false);
  if (!skyGl) {
    root.classList.add("cena-sem-webgl");
    return () => root.classList.remove("cena-sem-webgl");
  }
  root.classList.remove("cena-sem-webgl");
  const mistGl = mist ? createProgram(mist, MIST, true) : null;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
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
      pageTop("[data-ceu='amanhecer']", "top"),
    );
    if (mist && mistGl) {
      mist.width = Math.max(2, Math.round(mist.clientWidth / 5));
      mist.height = Math.max(2, Math.round(mist.clientHeight / 5));
      mistGl.gl.viewport(0, 0, mist.width, mist.height);
      mistGl.gl.uniform2f(mistGl.u("uTela"), mist.width, mist.height);
    }
  };
  const draw = () => {
    skyGl.gl.uniform1f(skyGl.u("uTempo"), time);
    skyGl.gl.drawArrays(skyGl.gl.TRIANGLES, 0, 3);
    if (mistGl) {
      mistGl.gl.uniform1f(mistGl.u("uTempo"), time);
      mistGl.gl.clear(mistGl.gl.COLOR_BUFFER_BIT);
      mistGl.gl.drawArrays(mistGl.gl.TRIANGLES, 0, 3);
    }
  };
  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    if (now - last < 64) return; // ~15 fps: the motion is slow
    const step = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (now - scrolledAt < 180) return; // still while the page scrolls
    time += step;
    draw();
  };
  const toggle = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!still && !document.hidden && !reduce.matches) frame = requestAnimationFrame(loop);
    else draw();
  };
  const onScroll = () => {
    scrolledAt = performance.now();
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
    cancelAnimationFrame(frame);
    root.classList.remove("cena-webgl");
    root.classList.add("cena-sem-webgl");
  };
  sky.addEventListener("webglcontextlost", lost);
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("visibilitychange", toggle);
  reduce.addEventListener("change", toggle);
  return () => {
    cancelAnimationFrame(frame);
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
