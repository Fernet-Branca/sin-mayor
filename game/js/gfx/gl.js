// WebGL2-pipeline: geometri (färg/normal/ljus) → ljusackumulering → komposit → partiklar → bloom → skärm.
import { tr } from '../i18n.js';
import { SIZE } from '../sim/state.js';

export const OX = SIZE * 32, OY = 120;
const HS = SIZE * 8; // höjdkartans upplösning

const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
const float OX = ${OX}.0, OY = ${OY}.0;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
vec2 tileAt(vec2 world, float z){ float X=(world.x-OX)/32.0, Y=(world.y+z-OY)/16.0; return vec2((X+Y)*0.5, (Y-X)*0.5); }
`;

const QUAD = 'vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));';

const SPRITE_VS = `${COMMON}
layout(location=0) in vec4 aDst; layout(location=1) in vec4 aSrc; layout(location=2) in vec4 aTint;
uniform vec2 uOrigin, uSize;
out vec2 vLocal; out vec2 vWorld; flat out vec4 vSrc; flat out vec4 vTint; flat out vec2 vDim;
void main(){ ${QUAD}
  vLocal = c*aDst.zw; vWorld = aDst.xy + vLocal; vSrc = aSrc; vTint = aTint; vDim = aDst.zw;
  gl_Position = vec4((vWorld - uOrigin)/uSize*2.0 - 1.0, 0.0, 1.0); }`;

const GEOM_FS = `${COMMON}
in vec2 vLocal; in vec2 vWorld; flat in vec4 vSrc; flat in vec4 vTint; flat in vec2 vDim;
uniform sampler2D uCol, uNrm, uEmi; uniform float uTime;
layout(location=0) out vec4 oCol; layout(location=1) out vec4 oNrm; layout(location=2) out vec4 oEmi;
void main(){
  ivec2 local = ivec2(floor(vLocal));
  float phase = vSrc.w;
  // lövverk vajar i vinden
  ivec2 probe = ivec2(vSrc.xy) + local;
  if (texelFetch(uEmi, probe, 0).a*255.0 > 2.5 && texelFetch(uEmi, probe, 0).a*255.0 < 3.5) {
    float h = texelFetch(uNrm, probe, 0).a*255.0;
    local.x = clamp(local.x + int(floor(sin(uTime*1.7 + phase + h*0.08)*min(h,40.0)/26.0 + 0.5)), 0, int(vDim.x)-1);
  }
  ivec2 t = ivec2(vSrc.xy) + local;
  vec4 col = texelFetch(uCol, t, 0);
  if (col.a < 0.5) discard;
  vec4 nrm = texelFetch(uNrm, t, 0), emi = texelFetch(uEmi, t, 0);
  float z = nrm.a*255.0 + vSrc.z;
  float ground = floor(vWorld.y) + z;
  gl_FragDepth = clamp(1.0 - ground/4096.0, 0.0, 1.0);
  int mat = int(emi.a*255.0 + 0.5);
  float e = vTint.a;
  if (mat == 4) e *= step(0.5, fract(uTime*1.6 + floor((vWorld.x + vWorld.y)/6.0)*0.5));
  if (mat == 5) e *= (hash(vec2(floor(uTime*9.0), phase)) > 0.965) ? 0.2 : 0.92 + 0.08*sin(uTime*30.0 + phase);
  oCol = vec4(col.rgb*vTint.rgb, 1.0);
  oNrm = vec4(nrm.rgb, clamp(z/255.0, 0.0, 1.0));
  oEmi = vec4(emi.rgb*e, emi.a);
}`;

const GHOST_FS = `${COMMON}
in vec2 vLocal; flat in vec4 vSrc; flat in vec4 vTint;
uniform sampler2D uCol; out vec4 o;
void main(){ vec4 c = texelFetch(uCol, ivec2(vSrc.xy) + ivec2(floor(vLocal)), 0);
  if (c.a < 0.5) discard; o = vec4(c.rgb*vTint.rgb, 1.0)*vTint.a; }`;

const LIGHT_VS = `${COMMON}
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aColor;
uniform vec2 uOrigin, uSize;
flat out vec4 vPos; flat out vec4 vColor;
void main(){ ${QUAD}
  vec2 g = vec2(OX + (aPos.x-aPos.y)*32.0, OY + (aPos.x+aPos.y)*16.0);
  float r = aPos.w;
  vec2 lo = vec2(g.x - r*46.0, g.y - r*23.0 - aPos.z - r*40.0), hi = vec2(g.x + r*46.0, g.y + r*23.0);
  vec2 w = mix(lo, hi, c);
  vPos = aPos; vColor = aColor;
  gl_Position = vec4((w - uOrigin)/uSize*2.0 - 1.0, 0.0, 1.0); }`;

const LIGHT_FS = `${COMMON}
flat in vec4 vPos; flat in vec4 vColor;
uniform sampler2D uNrm; uniform vec2 uOrigin; uniform float uScale;
out vec4 o;
void main(){
  vec4 n = texelFetch(uNrm, ivec2(gl_FragCoord.xy), 0);
  float z = n.a*255.0;
  vec2 uv = tileAt(uOrigin + gl_FragCoord.xy, z);
  vec3 d = vec3((vPos.x - uv.x)*40.0, (vPos.y - uv.y)*40.0, vPos.z - z);
  float dist = length(d);
  float att = clamp(1.0 - dist/(vPos.w*40.0), 0.0, 1.0);
  if (att <= 0.0) discard;
  vec3 nn = normalize(n.rgb*2.0 - 1.0);
  float facing = clamp(dot(nn, d/max(dist, 0.001))*0.75 + 0.35, 0.0, 1.0);
  o = vec4(vColor.rgb * vColor.a * att*att * facing * uScale, 1.0);
}`;

const FULL_VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;

const COMPOSE_FS = `${COMMON}
uniform sampler2D uCol, uNrm, uEmi, uLight, uHeight, uOverlay;
uniform vec2 uOrigin, uSize;
uniform vec3 uAmbient, uSunColor, uSunDir;
uniform float uTime, uNight, uScale, uRain, uQuality, uOverlayOn, uMaxHeight;
uniform int uSteps;
uniform vec4 uCursor, uCursorColor;
out vec4 o;

float heightAt(vec2 uv){
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x >= ${SIZE}.0 || uv.y >= ${SIZE}.0) return 0.0;
  return texture(uHeight, uv/${SIZE}.0).r*255.0;
}
float shadow(vec2 uv, float z, vec3 n){
  vec3 p = vec3(uv + n.xy*0.14, z + 2.0);
  vec3 step = vec3(uSunDir.xy, uSunDir.z*40.0) * (0.12 * 44.0 / float(uSteps));
  float len = max(length(uSunDir.xy), 0.1); step /= len;
  for (int i = 1; i < uSteps; i++) {
    vec3 q = p + step*float(i);
    if (q.z > uMaxHeight) break;   // ovanför högsta huset finns inget som skuggar
    if (heightAt(q.xy) > q.z) return 0.0;
  }
  return 1.0;
}
vec3 reflection(ivec2 f, float wave){
  vec3 sum = vec3(0.0);
  for (int i = 1; i <= 9; i++) {
    float d = float(i)*7.0;
    ivec2 at = ivec2(f.x + int(wave*float(i)*0.6), f.y - int(d));
    if (at.y < 0 || at.x < 0 || at.x >= int(uSize.x)) continue;
    vec4 e = texelFetch(uEmi, at, 0);
    float z = texelFetch(uNrm, at, 0).a*255.0;
    float match = 1.0 - clamp(abs(z - d*0.5)/28.0, 0.0, 1.0);
    sum += (e.rgb*1.3 + (z > 4.0 ? texelFetch(uCol, at, 0).rgb*0.22*(1.0-uNight*0.7) : vec3(0.0))) * match;
  }
  return sum*0.45;
}
void main(){
  ivec2 f = ivec2(gl_FragCoord.xy);
  vec2 world = uOrigin + gl_FragCoord.xy;
  vec4 col = texelFetch(uCol, f, 0), nrm = texelFetch(uNrm, f, 0), emi = texelFetch(uEmi, f, 0);
  int mat = int(emi.a*255.0 + 0.5);
  bool sea = col.a < 0.5;
  float z = sea ? 0.0 : nrm.a*255.0;
  vec3 n = sea ? vec3(0,0,1) : normalize(nrm.rgb*2.0 - 1.0);
  vec2 uv = tileAt(world, z);
  if (sea) { mat = 1; col = vec4(0.11, 0.28, 0.47, 1.0); emi = vec4(0.0); }
  vec3 light = texelFetch(uLight, f, 0).rgb / uScale;

  float ndl = max(dot(n, uSunDir), 0.0);
  float sh = (uQuality > 0.5 && ndl > 0.0) ? shadow(uv, z, n) : 1.0;
  float cloud = smoothstep(0.52, 0.78, vnoise(world/190.0 + vec2(uTime*0.035, uTime*0.012))*0.7 + vnoise(world/70.0 + uTime*0.05)*0.3);
  sh *= 1.0 - cloud*0.55*(1.0-uNight);
  // mörkare hörn intill väggar
  float ao = 1.0;
  if (z < 3.0 && uQuality > 0.5) {
    float occ = 0.0;
    occ += step(4.0, heightAt(uv + vec2(0.16, 0.0))) + step(4.0, heightAt(uv - vec2(0.16, 0.0)));
    occ += step(4.0, heightAt(uv + vec2(0.0, 0.16))) + step(4.0, heightAt(uv - vec2(0.0, 0.16)));
    ao = 1.0 - occ*0.09;
  }
  vec3 c = col.rgb * (uAmbient*ao + uSunColor*ndl*sh + light);

  if (mat == 1) {
    float w1 = vnoise(world/vec2(14.0, 6.0) + vec2(uTime*0.55, uTime*0.3));
    float w2 = vnoise(world/vec2(7.0, 3.5) - vec2(uTime*0.4, -uTime*0.7));
    float wave = (w1 + w2 - 1.0);
    vec3 base = mix(col.rgb, vec3(0.05, 0.45, 0.55), clamp(w1*0.6, 0.0, 1.0)*0.5);
    c = base * (uAmbient + uSunColor*sh*0.8 + light) * (1.0 + wave*0.22);
    float crest = step(0.55, wave);
    c += crest * (uSunColor*0.5*sh + vec3(0.04, 0.06, 0.1));
    if (uQuality > 0.5 && !sea) c += reflection(f, wave*4.0) * (0.45 + uNight*0.7);
    if (hash(floor(world/2.0) + floor(uTime*3.0)) > 0.9985) c += uSunColor*0.9*sh;
    // skum mot stranden
    float shore = 0.0;
    float reach = 5.0 + 3.0*sin(uTime*1.6 + (world.x + world.y)*0.045);
    for (int i = 0; i < 4; i++) {
      vec2 d = i == 0 ? vec2(1,0.5) : i == 1 ? vec2(-1,0.5) : i == 2 ? vec2(1,-0.5) : vec2(-1,-0.5);
      ivec2 at = f + ivec2(d*reach);
      if (at.x < 0 || at.y < 0 || at.x >= int(uSize.x) || at.y >= int(uSize.y)) continue;
      int m = int(texelFetch(uEmi, at, 0).a*255.0 + 0.5);
      if (texelFetch(uCol, at, 0).a > 0.5 && m != 1 && texelFetch(uNrm, at, 0).a*255.0 < 2.0) shore = 1.0;
    }
    if (!sea) c = mix(c, vec3(0.86, 0.95, 1.0)*(uAmbient + uSunColor*0.6 + light), shore*0.6*step(0.35, vnoise(world/3.0 + uTime)));
  } else if (mat == 2 && uRain > 0.0 && uQuality > 0.5) {
    float puddle = smoothstep(0.35, 0.7, vnoise(world/vec2(38.0, 19.0)));
    c *= 1.0 - 0.25*uRain;
    c += reflection(f, (vnoise(world/4.0 + uTime*3.0)-0.5)*2.0) * uRain * (0.3 + puddle*1.1);
    c += light * 0.12 * puddle * uRain;
  }
  // tunn kontur där ett föremål står framför något längre bort
  if (!sea && z > 2.0 && z < 250.0) {
    float depth = world.y + z, edge = 0.0;
    for (int i = 0; i < 3; i++) {
      ivec2 d = i == 0 ? ivec2(1,0) : i == 1 ? ivec2(-1,0) : ivec2(0,1);
      ivec2 at = f + d;
      if (at.x < 0 || at.x >= int(uSize.x) || at.y >= int(uSize.y)) continue;
      float zn = texelFetch(uCol, at, 0).a > 0.5 ? texelFetch(uNrm, at, 0).a*255.0 : 0.0;
      if (depth - (world.y + float(d.y) + zn) > 16.0) edge = 1.0;
    }
    c = mix(c, c*vec3(0.42, 0.34, 0.55), edge);
  }
  c += emi.rgb * mix(0.22, 1.15, uNight);

  if (uOverlayOn > 0.5 && z < 40.0 && uv.x >= 0.0 && uv.y >= 0.0 && uv.x < ${SIZE}.0 && uv.y < ${SIZE}.0) {
    vec4 ov = texelFetch(uOverlay, ivec2(uv), 0);
    c = mix(c, ov.rgb, ov.a);
  }
  if (uCursor.w > 0.5 && z < 2.0) {
    vec2 r = uv - uCursor.xy;
    if (r.x >= 0.0 && r.y >= 0.0 && r.x < uCursor.z && r.y < uCursor.z) {
      float edge = min(min(r.x, r.y), min(uCursor.z - r.x, uCursor.z - r.y));
      c = mix(c, uCursorColor.rgb, edge < 0.05 ? 0.95 : uCursorColor.a);
    }
  }
  o = vec4(c, 1.0);
}`;

const PART_VS = `${COMMON}
layout(location=0) in vec4 aDst; layout(location=1) in vec4 aColor; layout(location=2) in vec2 aExtra;
uniform vec2 uOrigin, uSize;
flat out vec4 vColor; flat out float vAdd;
void main(){ ${QUAD}
  vec2 w = floor(aDst.xy) + c*aDst.zw; vColor = aColor; vAdd = aExtra.y;
  float depth = clamp(1.0 - aExtra.x/4096.0, 0.0, 1.0);
  gl_Position = vec4((w - uOrigin)/uSize*2.0 - 1.0, depth*2.0-1.0, 1.0); }`;
const PART_FS = `${COMMON}
flat in vec4 vColor; flat in float vAdd; out vec4 o;
void main(){ o = vec4(vColor.rgb*vColor.a, vColor.a*(1.0 - vAdd)); }`;

const BRIGHT_FS = `${COMMON}
uniform sampler2D uScene, uEmi; uniform vec2 uTexel; uniform float uNight; out vec4 o;
void main(){ vec2 uv = gl_FragCoord.xy*uTexel;
  vec3 s = texture(uScene, uv).rgb; vec3 e = texture(uEmi, uv).rgb;
  o = vec4(max(s - 0.78, 0.0)*1.4 + e*mix(0.08, 0.7, uNight), 1.0); }`;
const BLUR_FS = `${COMMON}
uniform sampler2D uTex; uniform vec2 uTexel, uDir; out vec4 o;
void main(){ vec2 uv = gl_FragCoord.xy*uTexel; vec3 s = texture(uTex, uv).rgb*0.227;
  s += (texture(uTex, uv + uDir*1.385).rgb + texture(uTex, uv - uDir*1.385).rgb)*0.316;
  s += (texture(uTex, uv + uDir*3.231).rgb + texture(uTex, uv - uDir*3.231).rgb)*0.070;
  o = vec4(s, 1.0); }`;

const FINAL_FS = `${COMMON}
uniform sampler2D uScene, uBloom1, uBloom2; uniform vec2 uSize, uCanvas; uniform float uScale, uTime, uRain, uQuality, uNight;
out vec4 o;
void main(){
  vec2 p = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uScale;   // bildpixlar uppifrån
  vec2 uv = p/uSize;
  vec3 c = texelFetch(uScene, ivec2(p), 0).rgb;
  if (uQuality > 0.5) c += texture(uBloom1, uv).rgb*0.55 + texture(uBloom2, uv).rgb*0.75;
  if (uRain > 0.0) {
    vec2 q = vec2(floor(p.x + p.y*0.28), floor((p.y - uTime*420.0)/14.0));
    float drop = step(0.985, hash(q*vec2(1.0, 0.37)));
    c = mix(c, c*vec3(0.82, 0.86, 1.0), uRain*0.6) + drop*uRain*vec3(0.22, 0.26, 0.36);
  }
  vec2 v = gl_FragCoord.xy/uCanvas - 0.5;
  c *= 1.0 - dot(v, v)*0.45;
  c = c/(1.0 + max(c - 0.85, 0.0)*0.55);
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(lum), c, 1.14);
  c += vec3(0.018, 0.0, 0.035)*uNight;
  o = vec4(c, 1.0);
}`;

export function createPipeline(canvas, atlas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (!gl) throw new Error(tr('Webbläsaren saknar WebGL2. Uppdatera den eller slå på hårdvaruacceleration.'));
  const floatOk = !!gl.getExtension('EXT_color_buffer_float');
  const lightScale = floatOk ? 1 : 0.25;

  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(`Shaderfel: ${gl.getShaderInfoLog(sh)}`);
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Länkfel: ${gl.getProgramInfoLog(p)}`);
    const cache = {};
    return { p, u: (name) => (name in cache ? cache[name] : (cache[name] = gl.getUniformLocation(p, name))) };
  };
  const prog = {
    geom: program(SPRITE_VS, GEOM_FS), ghost: program(SPRITE_VS, GHOST_FS), light: program(LIGHT_VS, LIGHT_FS),
    compose: program(FULL_VS, COMPOSE_FS), part: program(PART_VS, PART_FS), bright: program(FULL_VS, BRIGHT_FS),
    blur: program(FULL_VS, BLUR_FS), final: program(FULL_VS, FINAL_FS),
  };

  const texture = (w, h, { internal = gl.RGBA8, format = gl.RGBA, type = gl.UNSIGNED_BYTE, data = null, filter = gl.NEAREST } = {}) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const atlasTex = {
    col: texture(atlas.width, atlas.height, { data: atlas.col }),
    nrm: texture(atlas.width, atlas.height, { data: atlas.nrm }),
    emi: texture(atlas.width, atlas.height, { data: atlas.emi }),
  };
  const heightTex = texture(HS, HS, { internal: gl.R8, format: gl.RED });
  const overlayTex = texture(SIZE, SIZE);

  const fbo = (textures, depth) => {
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    return f;
  };

  let targets = null;
  function resize(w, h) {
    if (targets && targets.w === w && targets.h === h) return;
    if (targets) { targets.textures.forEach((t) => gl.deleteTexture(t)); targets.fbos.forEach((f) => gl.deleteFramebuffer(f)); gl.deleteRenderbuffer(targets.depth); }
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    const col = texture(w, h, { filter: gl.LINEAR }), nrm = texture(w, h), emi = texture(w, h, { filter: gl.LINEAR });
    const light = texture(w, h, floatOk ? { internal: gl.RGBA16F, type: gl.HALF_FLOAT } : {});
    const scene = texture(w, h, { filter: gl.LINEAR });
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1), qw = Math.max(1, w >> 2), qh = Math.max(1, h >> 2);
    const lin = { filter: gl.LINEAR };
    const a1 = texture(hw, hh, lin), b1 = texture(hw, hh, lin), a2 = texture(qw, qh, lin), b2 = texture(qw, qh, lin);
    const f = { geom: fbo([col, nrm, emi], depth), light: fbo([light]), scene: fbo([scene]), part: fbo([scene], depth), a1: fbo([a1]), b1: fbo([b1]), a2: fbo([a2]), b2: fbo([b2]) };
    targets = { w, h, hw, hh, qw, qh, depth, col, nrm, emi, light, scene, a1, b1, a2, b2, f, textures: [col, nrm, emi, light, scene, a1, b1, a2, b2], fbos: Object.values(f) };
  }

  // Instansbuffert: beskrivna som antal flyttal per attribut
  const batch = (sizes) => {
    const vao = gl.createVertexArray(), buf = gl.createBuffer();
    const stride = sizes.reduce((a, b) => a + b, 0) * 4;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    let off = 0;
    sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, off);
      gl.vertexAttribDivisor(i, 1);
      off += n * 4;
    });
    gl.bindVertexArray(null);
    let count = 0, data = new Float32Array(1024);
    return {
      upload(array) {
        count = array.length / (stride / 4);
        // återanvänd bufferten i stället för att skapa en ny varje bildruta
        if (array.length > data.length) data = new Float32Array(Math.ceil(array.length * 1.5));
        data.set(array);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, array.length), gl.DYNAMIC_DRAW);
      },
      draw() {
        if (!count) return;
        gl.bindVertexArray(vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      },
    };
  };
  const batches = { static: batch([4, 4, 4]), dynamic: batch([4, 4, 4]), ghost: batch([4, 4, 4]), lights: batch([4, 4]), particles: batch([4, 4, 2]) };

  const bind = (p, name, unit, tex) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(p.u(name), unit);
  };
  const use = (p, target, w, h) => {
    gl.useProgram(p.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
  };
  const full = () => { gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  function render(f) {
    const t = targets;
    // 1. geometri
    let p = prog.geom;
    use(p, t.f.geom, t.w, t.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    bind(p, 'uCol', 0, atlasTex.col); bind(p, 'uNrm', 1, atlasTex.nrm); bind(p, 'uEmi', 2, atlasTex.emi);
    gl.uniform2f(p.u('uOrigin'), f.x, f.y); gl.uniform2f(p.u('uSize'), t.w, t.h); gl.uniform1f(p.u('uTime'), f.time);
    batches.static.draw();
    batches.dynamic.draw();

    // 2. ljus
    p = prog.light;
    use(p, t.f.light, t.w, t.h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    bind(p, 'uNrm', 0, t.nrm);
    gl.uniform2f(p.u('uOrigin'), f.x, f.y); gl.uniform2f(p.u('uSize'), t.w, t.h); gl.uniform1f(p.u('uScale'), lightScale);
    batches.lights.draw();

    // 3. komposit
    p = prog.compose;
    use(p, t.f.scene, t.w, t.h);
    bind(p, 'uCol', 0, t.col); bind(p, 'uNrm', 1, t.nrm); bind(p, 'uEmi', 2, t.emi); bind(p, 'uLight', 3, t.light); bind(p, 'uHeight', 4, heightTex); bind(p, 'uOverlay', 5, overlayTex);
    gl.uniform2f(p.u('uOrigin'), f.x, f.y); gl.uniform2f(p.u('uSize'), t.w, t.h);
    gl.uniform3fv(p.u('uAmbient'), f.ambient); gl.uniform3fv(p.u('uSunColor'), f.sunColor); gl.uniform3fv(p.u('uSunDir'), f.sunDir);
    gl.uniform1f(p.u('uTime'), f.time); gl.uniform1f(p.u('uNight'), f.night); gl.uniform1f(p.u('uScale'), lightScale);
    gl.uniform1f(p.u('uRain'), f.rain); gl.uniform1f(p.u('uQuality'), f.quality); gl.uniform1f(p.u('uOverlayOn'), f.overlay ? 1 : 0);
    gl.uniform1f(p.u('uMaxHeight'), f.maxHeight); gl.uniform1i(p.u('uSteps'), f.scale < 1 ? 22 : 44); // utzoomat räcker grövre skuggor
    gl.uniform4fv(p.u('uCursor'), f.cursor); gl.uniform4fv(p.u('uCursorColor'), f.cursorColor);
    full();

    // 4. partiklar och spökbyggnad
    p = prog.part;
    use(p, t.f.part, t.w, t.h);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2f(p.u('uOrigin'), f.x, f.y); gl.uniform2f(p.u('uSize'), t.w, t.h);
    batches.particles.draw();
    p = prog.ghost;
    gl.useProgram(p.p); gl.disable(gl.DEPTH_TEST);
    bind(p, 'uCol', 0, atlasTex.col);
    gl.uniform2f(p.u('uOrigin'), f.x, f.y); gl.uniform2f(p.u('uSize'), t.w, t.h);
    batches.ghost.draw();
    gl.depthMask(true);

    // 5. glöd
    if (f.quality) {
      p = prog.bright;
      use(p, t.f.a1, t.hw, t.hh);
      bind(p, 'uScene', 0, t.scene); bind(p, 'uEmi', 1, t.emi);
      gl.uniform2f(p.u('uTexel'), 1 / t.hw, 1 / t.hh); gl.uniform1f(p.u('uNight'), f.night);
      full();
      p = prog.blur;
      const blur = (src, dst, w, h, dx, dy) => {
        use(p, dst, w, h);
        bind(p, 'uTex', 0, src);
        gl.uniform2f(p.u('uTexel'), 1 / w, 1 / h); gl.uniform2f(p.u('uDir'), dx / w, dy / h);
        full();
      };
      blur(t.a1, t.f.b1, t.hw, t.hh, 1, 0); blur(t.b1, t.f.a1, t.hw, t.hh, 0, 1);
      blur(t.a1, t.f.b2, t.qw, t.qh, 1.6, 0); blur(t.b2, t.f.a2, t.qw, t.qh, 0, 1.6);
    }

    // 6. till skärmen
    p = prog.final;
    use(p, null, canvas.width, canvas.height);
    bind(p, 'uScene', 0, t.scene); bind(p, 'uBloom1', 1, t.a1); bind(p, 'uBloom2', 2, t.a2);
    gl.uniform2f(p.u('uSize'), t.w, t.h); gl.uniform2f(p.u('uCanvas'), canvas.width, canvas.height);
    gl.uniform1f(p.u('uScale'), f.scale); gl.uniform1f(p.u('uTime'), f.time); gl.uniform1f(p.u('uRain'), f.rain);
    gl.uniform1f(p.u('uQuality'), f.quality); gl.uniform1f(p.u('uNight'), f.night);
    full();
  }

  const upload = (tex, w, h, format, data) => {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, format, gl.UNSIGNED_BYTE, data);
  };

  return {
    gl, batches, resize, render,
    setHeight: (data) => upload(heightTex, HS, HS, gl.RED, data),
    setOverlay: (data) => upload(overlayTex, SIZE, SIZE, gl.RGBA, data),
    maxSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
  };
}
