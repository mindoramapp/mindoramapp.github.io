// What the landing's two skies (CeuVivo, aurora) share: noise and the setup of a full-canvas shader.
const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";

export const COMMON = `precision highp float;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ruido(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*ruido(p);p=p*2.02+vec2(13.1,7.7);a*=.5;}return s;}
float passo(float a,float b,float x){return smoothstep(0.,1.,clamp((x-a)/(b-a),0.,1.));}
`;

interface Program {
  gl: WebGLRenderingContext;
  u: (name: string) => WebGLUniformLocation | null;
}

export function createProgram(
  canvas: HTMLCanvasElement,
  frag: string,
  alpha: boolean,
  /** Keeps what was drawn before, for a canvas that redraws only a part of itself. */
  keep = false,
): Program | null {
  const gl = canvas.getContext("webgl", {
    alpha,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: keep,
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

/**
 * Calls `step` every `gap()` ms, on a screen frame. It sleeps in between: asking for every frame
 * just to skip most of them made the browser update the whole page 60 times a second.
 */
export function createPulse(gap: () => number, step: (now: number) => void) {
  let timer = 0;
  let frame = 0;
  let running = false;
  const next = () => {
    // A little early, so the wait for the frame doesn't push it to the one after.
    timer = window.setTimeout(() => {
      frame = requestAnimationFrame((now) => {
        if (!running) return;
        step(now);
        next();
      });
    }, gap() - 8);
  };
  const stop = () => {
    running = false;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  };
  return {
    start() {
      stop();
      running = true;
      next();
    },
    stop,
    running: () => running,
  };
}
