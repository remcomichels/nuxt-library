// Draws liquid metal with WebGL 2. A browser allows about 16 WebGL canvases on a page, so all
// metal on the page shares one: it draws each piece in turn, and the piece copies the result.

export type Rgb = [number, number, number]

/** A shape with round corners. Positions are in px from the middle of the canvas. */
export interface Shape {
  x: number
  y: number
  width: number
  height: number
  radius: number
}

export interface Piece {
  look: 'ring' | 'solid' | 'text'
  /** Size of the canvas in px, and how many real pixels there are in one. */
  width: number
  height: number
  density: number
  shape: Shape
  thickness: number
  /** Seconds of flowing so far. */
  time: number
  light: Rgb
  dark: Rgb
  rainbow: number
  glow: number
  scale: number
  /** Where the pointer is, and how hard it pulls from 0 to 1. */
  pointer: { x: number, y: number, force: number }
  /** What catches the light, at most four. */
  neighbours: Shape[]
  /** The letters, white on nothing, as large as the canvas. */
  letters?: HTMLCanvasElement
  /** Change this number when the letters changed. */
  lettersVersion?: number
}

const VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0, 1);
}`

const FRAGMENT = `#version 300 es
precision highp float;
uniform int look;
uniform vec2 size;
uniform float density, thickness, time, rainbow, glow, scale;
uniform vec4 shape;
uniform float corner;
uniform vec3 light, dark, pointer;
uniform vec4 near[4];
uniform float nearCorner[4];
uniform int nearCount;
uniform sampler2D letters;
out vec4 result;

float random(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.y);
}

float noise(vec2 p) {
  vec2 cell = floor(p), at = fract(p);
  at = at * at * at * (at * (at * 6.0 - 15.0) + 10.0);
  return mix(mix(random(cell), random(cell + vec2(1, 0)), at.x), mix(random(cell + vec2(0, 1)), random(cell + 1.0), at.x), at.y);
}

/** Distance to the edge of a shape with round corners: negative inside. */
float edge(vec2 p, vec4 box, float round) {
  vec2 q = abs(p - box.xy) - box.zw + round;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - round;
}

/** What the metal reflects: a bright window, a dark room and a second, narrow lamp. */
float room(float u) {
  u = fract(u);
  float window = smoothstep(0.0, 0.2, u) * (1.0 - smoothstep(0.56, 0.61, u));
  float lamp = smoothstep(0.7, 0.78, u) * (1.0 - smoothstep(0.86, 0.89, u));
  return window * (0.72 + 0.5 * u) + lamp * 0.6;
}

/** The colour of the metal. lean is how the surface tilts there, -1 to 1 in both directions. */
vec3 metal(vec2 p, vec2 lean) {
  float reach = 90.0 * scale;
  vec2 sun = vec2(cos(time * 0.31), sin(time * 0.31));
  vec2 drift = vec2(time * 0.11, -time * 0.07);
  float flow = noise(p / reach * 1.7 + drift) + 0.5 * noise(p / reach * 3.9 - drift * 1.6);
  float u = dot(lean, sun) * 0.5 + dot(p, vec2(0.55, 0.83)) / reach * 0.55 + flow * 0.75 + time * 0.06;
  // Red bends less than blue, which leaves a rainbow along every hard edge.
  float split = 0.055 * rainbow;
  vec3 seen = vec3(room(u + split), room(u), room(u - split));
  return mix(dark, light, clamp(seen, 0.0, 1.15));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * density - gl_FragCoord.y) / density - size * 0.5;
  float soft = 0.75 / density;
  float far = edge(p, shape, corner);
  vec3 color = vec3(0);
  float cover = 0.0;

  if (look == 2) {
    vec2 at = vec2(p.x + size.x * 0.5, p.y + size.y * 0.5) / size;
    cover = texture(letters, at).a;
    vec2 slope = vec2(0);
    // The letters get round edges: where there is less letter, the surface leans that way.
    if (cover > 0.0) {
      for (int i = 0; i < 8; i++) {
        float turn = float(i) * 0.785398;
        vec2 way = vec2(cos(turn), sin(turn));
        slope -= way * (texture(letters, at + way * thickness / size).a + texture(letters, at + way * thickness * 0.45 / size).a);
      }
      color = metal(p, slope * 0.3);
    }
  } else {
    // The metal reaches for the pointer, as if that is a magnet.
    vec2 away = p - pointer.xy;
    float pull = pointer.z * exp(-dot(away, away) / 700.0) * min(6.0, 2.0 + thickness);
    float d = far - pull;
    vec2 out2 = vec2(edge(p + vec2(0.5, 0), shape, corner) - edge(p - vec2(0.5, 0), shape, corner), edge(p + vec2(0, 0.5), shape, corner) - edge(p - vec2(0, 0.5), shape, corner));
    if (look == 0) {
      float half_ = thickness * 0.5 * (0.8 + 0.4 * noise(p / 26.0 + time * 0.25)) + pull * 0.5;
      // The inner side stays where it is.
      float middle = far + thickness * 0.5 - pull * 0.5;
      float across = middle / half_;
      cover = 1.0 - smoothstep(-soft, soft, abs(middle) - half_);
      color = metal(p, out2 * clamp(across, -1.0, 1.0) + out2 * 0.5);
      // A tube is darker where it turns away.
      color *= 1.0 - 0.45 * pow(min(1.0, abs(across)), 4.0);
    } else {
      float bevel = min(shape.z, shape.w) * 0.8;
      float slope = pow(1.0 - clamp(-d / bevel, 0.0, 1.0), 2.0);
      cover = 1.0 - smoothstep(-soft, soft, d);
      color = metal(p, out2 * slope * 1.3 - away * pull * 0.008);
    }
  }
  result = vec4(color * cover, cover);

  if (look != 2 && far > -1.0 && glow > 0.0) {
    // A halo that wanders around the shape.
    float turn = time * 0.45 + sin(time * 0.23) * 1.6;
    vec2 way = normalize(p / (shape.zw + 1.0) + 1e-4);
    float lit = pow(0.5 + 0.5 * dot(way, vec2(cos(turn), sin(turn))), 3.0);
    vec2 rim = size * 0.5 - abs(p);
    float room_ = smoothstep(0.0, 14.0, min(rim.x, rim.y));
    vec3 tone = mix(light, light * (0.75 + 0.35 * cos(time * 0.4 + vec3(0, 2.1, 4.2))), rainbow * 0.6);
    float halo = lit * exp(-max(far, 0.0) / 9.0) * 0.5 * glow * room_ * (1.0 - cover);
    result += vec4(tone * halo, halo);

    for (int i = 0; i < nearCount; i++) {
      float d = edge(p, near[i], nearCorner[i]);
      float reach = exp(-max(far, 0.0) / 20.0) * (0.45 + 0.55 * lit) * glow * room_;
      float line = 1.0 - smoothstep(0.3, 1.3, abs(d + 0.7));
      float sheen = (1.0 - smoothstep(-1.0, 0.0, d)) * exp(d / 7.0) * 0.3;
      float caught = min(1.0, (line + sheen) * reach * 1.3) * (1.0 - result.a);
      result += vec4(tone * caught, caught);
    }
  }
}`

const UNIFORMS = ['look', 'size', 'density', 'thickness', 'time', 'rainbow', 'glow', 'scale', 'shape', 'corner', 'light', 'dark', 'pointer', 'near', 'nearCorner', 'nearCount', 'letters'] as const

interface Shared {
  canvas: HTMLCanvasElement
  gl: WebGL2RenderingContext
  at: Record<typeof UNIFORMS[number], WebGLUniformLocation | null>
}

let shared: Shared | undefined
let users = 0

function start(): Shared | undefined {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { antialias: false })
  if (!gl) return
  const program = gl.createProgram()
  for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return
    gl.shaderSource(shader, code)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  gl.useProgram(program)
  const at = Object.fromEntries(UNIFORMS.map(name => [name, gl.getUniformLocation(program, name)])) as Shared['at']
  // The next piece that draws starts again.
  canvas.addEventListener('webglcontextlost', () => { shared = undefined })
  return { canvas, gl, at }
}

export interface Metal {
  /** False when the browser can't draw it. */
  draw: (target: CanvasRenderingContext2D, piece: Piece) => boolean
  stop: () => void
}

export function useMetal(): Metal {
  users++
  let texture: WebGLTexture | undefined
  let version: number | undefined
  let owner: WebGL2RenderingContext | undefined

  function draw(target: CanvasRenderingContext2D, piece: Piece): boolean {
    shared ??= start()
    if (!shared || shared.gl.isContextLost()) return false
    const { canvas, gl, at } = shared
    const width = Math.round(piece.width * piece.density)
    const height = Math.round(piece.height * piece.density)
    if (width < 1 || height < 1) return false
    // It only grows, because a new size costs time.
    if (canvas.width < width) canvas.width = width
    if (canvas.height < height) canvas.height = height
    gl.viewport(0, 0, width, height)

    if (piece.letters && (owner !== gl || version !== piece.lettersVersion)) {
      if (owner !== gl) texture = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, texture!)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, piece.letters)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      owner = gl
      version = piece.lettersVersion
    }
    if (piece.letters) gl.bindTexture(gl.TEXTURE_2D, texture!)

    const { shape, pointer, neighbours } = piece
    const cornerOf = (it: Shape) => Math.min(it.radius, it.width / 2, it.height / 2)
    const boxOf = (it: Shape) => [it.x, it.y, it.width / 2, it.height / 2]
    gl.uniform1i(at.look, ['ring', 'solid', 'text'].indexOf(piece.look))
    gl.uniform2f(at.size, piece.width, piece.height)
    gl.uniform1f(at.density, piece.density)
    gl.uniform1f(at.thickness, piece.thickness)
    gl.uniform1f(at.time, piece.time)
    gl.uniform1f(at.rainbow, piece.rainbow)
    gl.uniform1f(at.glow, piece.glow)
    gl.uniform1f(at.scale, piece.scale)
    gl.uniform4fv(at.shape, boxOf(shape))
    gl.uniform1f(at.corner, cornerOf(shape))
    gl.uniform3fv(at.light, piece.light)
    gl.uniform3fv(at.dark, piece.dark)
    gl.uniform3f(at.pointer, pointer.x, pointer.y, pointer.force)
    gl.uniform1i(at.nearCount, neighbours.length)
    if (neighbours.length > 0) {
      gl.uniform4fv(at.near, neighbours.flatMap(boxOf))
      gl.uniform1fv(at.nearCorner, neighbours.map(cornerOf))
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    target.globalCompositeOperation = 'copy'
    target.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height)
    return true
  }

  function stop(): void {
    users--
    if (texture && owner && !owner.isContextLost()) owner.deleteTexture(texture)
    if (users > 0) return
    shared?.gl.getExtension('WEBGL_lose_context')?.loseContext()
    shared = undefined
  }

  return { draw, stop }
}
