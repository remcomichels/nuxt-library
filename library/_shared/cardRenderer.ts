// Draws many pictures as bent cards in 3D, with WebGL 2. CardStage.vue uses it.

export interface Picture {
  src: string
  /** Describes the picture for people who can't see it. */
  alt: string
  /** Where a click on the picture goes. */
  href?: string
}

/** What a gallery needs to know to place its cards. */
export interface View {
  width: number
  height: number
  /** The shortest side, for sizes in %. */
  side: number
  /** How far it moved by itself, in cards. */
  flow: number
  /** How far it was dragged, in cards. Positive brings the next card. */
  x: number
  /** The same up and down, for a gallery you can drag both ways. */
  y: number
}

/** One card. Positions are in px from the middle of the gallery: x to the right, y up, z towards the viewer. */
export interface Card {
  /** Stays the same while the card moves. */
  key: string
  /** Which picture is on it. */
  image: number
  x: number
  y: number
  z: number
  /** Turns the card around the vertical axis, in radians. */
  yaw?: number
  /** Turns the card around the horizontal axis, in radians. Positive looks down. */
  pitch?: number
  width: number
  height: number
  /** 1 / radius of the bend from left to right. Positive: the sides go backwards. 0 is flat. */
  bendX?: number
  /** The same from top to bottom. */
  bendY?: number
  /** px down for every px to the right, for a card that follows a slope. */
  slope?: number
  /** 0 is invisible. */
  opacity?: number
}

export interface Scene {
  cards: Card[]
  /** Everything leans around this depth. Usually the middle of the ring or globe. */
  pivot?: number
  /** Leans forward or backward, in degrees. Positive shows the top. */
  tilt?: number
  /** Turns like a clock, in degrees. */
  roll?: number
  /** Where the dimming is complete, in px. It starts at 0, the front. */
  far?: number
  /** The longest side that a card can get, in px, when cards change size while they move. It keeps the pictures sharp. */
  longest?: number
}

export interface Look {
  width: number
  height: number
  /** From the eye to the front, in px. */
  eye: number
  dim: number
  edge: number
  /** Part of the shortest side of a card, from 0 to 0.5. */
  rounding: number
  /** Red, green and blue from 0 to 1. */
  fade: number[]
  focus: number[]
}

const VERTEX = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=1) in vec4 place;
layout(location=2) in vec4 turn;
layout(location=3) in vec4 bend;
layout(location=4) in vec2 state;
uniform mat3 lean;
uniform vec2 view;
uniform float pivot, eye, far;
out vec3 at;
out vec2 spot;
out float depth;
flat out vec2 size;
flat out vec2 seen;
flat out float focused;
void main() {
  size = turn.zw;
  // A little larger than the card, so there is room for a soft edge.
  spot = corner * (size + 3.0);
  vec2 p = spot * (1.0 + state.x * 0.06);
  vec3 q = vec3(p, 0.0);
  if (abs(bend.x) > 1e-6) { float a = p.x * bend.x; q.x = sin(a) / bend.x; q.z += (cos(a) - 1.0) / bend.x; }
  if (abs(bend.y) > 1e-6) { float a = p.y * bend.y; q.y = sin(a) / bend.y; q.z += (cos(a) - 1.0) / bend.y; }
  q.y -= place.w * p.x;
  float c = cos(turn.y), s = sin(turn.y);
  q = vec3(q.x, c * q.y - s * q.z, s * q.y + c * q.z);
  c = cos(turn.x); s = sin(turn.x);
  q = vec3(c * q.x + s * q.z, q.y, c * q.z - s * q.x);
  q += place.xyz - vec3(0.0, 0.0, pivot);
  q = lean * q + vec3(0.0, 0.0, pivot);
  depth = clamp(-q.z / far, 0.0, 1.0);
  at = vec3(spot.x / size.x + 0.5, 0.5 - spot.y / size.y, bend.z);
  seen = vec2(bend.w, 0.0);
  focused = state.y;
  gl_Position = vec4(q.xy / (view * 0.5), 0.0, (eye - q.z) / eye);
}`

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 at;
in vec2 spot;
in float depth;
flat in vec2 size;
flat in vec2 seen;
flat in float focused;
uniform sampler2DArray pictures;
uniform vec3 fade, focus;
uniform vec2 screen;
uniform float dim, edge, rounding;
out vec4 result;
void main() {
  float r = min(rounding, 0.5) * min(size.x, size.y);
  vec2 d = abs(spot) - size * 0.5 + r;
  float outside = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
  float soft = max(fwidth(outside), 1e-4);
  float cover = clamp(0.5 - outside / soft, 0.0, 1.0);
  vec3 colour = mix(texture(pictures, at).rgb, fade, dim * depth);
  colour = mix(colour, focus, focused * clamp((outside + 4.0) / soft, 0.0, 1.0));
  vec2 away = gl_FragCoord.xy / screen * 2.0 - 1.0;
  float alpha = cover * seen.x * (1.0 - edge * smoothstep(0.45, 1.0, max(abs(away.x), abs(away.y))));
  result = vec4(colour * alpha, alpha);
}`

const COLUMNS = 16
const ROWS = 8
const FLOATS = 14

type Point = [number, number, number]

/** The nine numbers of the lean, column by column. */
function leanOf(scene: Scene): number[] {
  const [t, r] = [(scene.tilt ?? 0) * Math.PI / 180, -(scene.roll ?? 0) * Math.PI / 180]
  const [ct, st, cr, sr] = [Math.cos(t), Math.sin(t), Math.cos(r), Math.sin(r)]
  // First forward or backward, then like a clock.
  return [cr, sr, 0, -sr * ct, cr * ct, st, sr * st, -cr * st, ct]
}

/** Where a point of a card is, before the lean. x and y run from -0.5 to 0.5. */
function pointOf(card: Card, x: number, y: number): Point {
  const [px, py] = [x * card.width, y * card.height]
  const { bendX = 0, bendY = 0, slope = 0, yaw = 0, pitch = 0 } = card
  let [qx, qy, qz] = [px, py, 0]
  if (Math.abs(bendX) > 1e-6) { qx = Math.sin(px * bendX) / bendX; qz += (Math.cos(px * bendX) - 1) / bendX }
  if (Math.abs(bendY) > 1e-6) { qy = Math.sin(py * bendY) / bendY; qz += (Math.cos(py * bendY) - 1) / bendY }
  qy -= slope * px
  ;[qy, qz] = [Math.cos(pitch) * qy - Math.sin(pitch) * qz, Math.sin(pitch) * qy + Math.cos(pitch) * qz]
  ;[qx, qz] = [Math.cos(yaw) * qx + Math.sin(yaw) * qz, Math.cos(yaw) * qz - Math.sin(yaw) * qx]
  return [qx + card.x, qy + card.y, qz + card.z]
}

function leaned([x, y, z]: Point, m: number[], pivot: number): Point {
  const depth = z - pivot
  return [
    m[0]! * x + m[3]! * y + m[6]! * depth,
    m[1]! * x + m[4]! * y + m[7]! * depth,
    m[2]! * x + m[5]! * y + m[8]! * depth + pivot,
  ]
}

const OUTLINE: [number, number][] = [[-0.5, -0.5], [0, -0.5], [0.5, -0.5], [0.5, 0], [0.5, 0.5], [0, 0.5], [-0.5, 0.5], [-0.5, 0]]

/** The frontmost card at this place. x and y are in px from the top left of the gallery. */
export function cardAt(scene: Scene, look: Pick<Look, 'width' | 'height' | 'eye'>, x: number, y: number): Card | undefined {
  const lean = leanOf(scene)
  const pivot = scene.pivot ?? 0
  let found: Card | undefined
  let nearest = -Infinity
  for (const card of scene.cards) {
    if ((card.opacity ?? 1) < 0.1) continue
    const depth = leaned([card.x, card.y, card.z], lean, pivot)[2]
    if (depth <= nearest) continue
    const corners = OUTLINE.map(([u, v]) => leaned(pointOf(card, u, v), lean, pivot))
    if (corners.some(corner => corner[2] >= look.eye * 0.98)) continue
    const flat = corners.map(([cx, cy, cz]) => {
      const scale = look.eye / (look.eye - cz)
      return [look.width / 2 + cx * scale, look.height / 2 - cy * scale] as const
    })
    let inside = false
    flat.forEach(([ax, ay], index) => {
      const [bx, by] = flat[(index + 1) % flat.length]!
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside
    })
    if (inside) [found, nearest] = [card, depth]
  }
  return found
}

function compile(gl: WebGL2RenderingContext): WebGLProgram | undefined {
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : undefined
}

export interface CardRenderer {
  /** Makes room for this many pictures. True when they all have to be loaded again. */
  reserve: (count: number, ratio: number, longest: number) => boolean
  picture: (index: number, image: HTMLImageElement) => void
  /** `extra` gives, per card, how far it is lifted (0–1) and if it has the focus ring. */
  draw: (scene: Scene, look: Look, extra: (card: Card) => [number, number]) => void
  destroy: () => void
}

/** Nothing when the browser has no WebGL 2, or no room for another drawing. */
export function createCardRenderer(canvas: HTMLCanvasElement): CardRenderer | undefined {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: false, premultipliedAlpha: true })
  const program = gl && compile(gl)
  if (!gl || !program) return

  const uniforms = new Map<string, WebGLUniformLocation | null>()
  const at = (name: string) => {
    if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(program, name))
    return uniforms.get(name)!
  }

  // One grid of small triangles, used for every card, so that a card can bend.
  const corners: number[] = []
  const triangles: number[] = []
  for (let row = 0; row <= ROWS; row++) {
    for (let column = 0; column <= COLUMNS; column++) {
      corners.push(column / COLUMNS - 0.5, row / ROWS - 0.5)
      if (row === ROWS || column === COLUMNS) continue
      const first = row * (COLUMNS + 1) + column
      triangles.push(first, first + 1, first + COLUMNS + 1, first + 1, first + COLUMNS + 2, first + COLUMNS + 1)
    }
  }
  const [grid, order, cards] = [gl.createBuffer(), gl.createBuffer(), gl.createBuffer()]
  const setup = gl.createVertexArray()
  gl.bindVertexArray(setup)
  gl.bindBuffer(gl.ARRAY_BUFFER, grid)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW)
  gl.bindBuffer(gl.ARRAY_BUFFER, cards)
  for (const [index, size, offset] of [[1, 4, 0], [2, 4, 4], [3, 4, 8], [4, 2, 12]] as const) {
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, FLOATS * 4, offset * 4)
    gl.vertexAttribDivisor(index, 1)
  }
  gl.useProgram(program)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

  let texture: WebGLTexture | null = null
  let reserved = ''
  let largest = 0
  let layer = { width: 0, height: 0, levels: 0 }
  let blurry = false
  let data = new Float32Array(FLOATS * 64)
  const sheet = document.createElement('canvas')

  return {
    reserve(count, ratio, longest) {
      const most = Math.min(gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number, Math.max(1, count))
      // The longest side of a picture in memory. Many pictures get a smaller one: 96 MB is enough.
      let side = Math.min(1024, 2 ** Math.ceil(Math.log2(Math.max(64, longest))))
      const area = Math.min(ratio, 1 / ratio)
      while (side > 128 && side * side * area * 4 * 1.34 * most > 96e6) side /= 2
      const next = `${most} ${ratio.toFixed(3)}`
      // Pictures that are larger than needed can stay.
      if (next === reserved && side <= largest) return false
      reserved = next
      largest = side
      const width = Math.max(1, Math.round(ratio >= 1 ? side : side * ratio))
      const height = Math.max(1, Math.round(ratio >= 1 ? side / ratio : side))
      layer = { width, height, levels: Math.floor(Math.log2(Math.max(width, height))) + 1 }
      gl.deleteTexture(texture)
      texture = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture)
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, layer.levels, gl.RGBA8, width, height, most)
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      // Keeps cards sharp that you see from the side.
      const sharp = gl.getExtension('EXT_texture_filter_anisotropic')
      if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number))
      return true
    },

    picture(index, image) {
      const context = sheet.getContext('2d')
      if (!context || !texture) return
      sheet.width = layer.width
      sheet.height = layer.height
      // Fills the card and cuts off the rest, as object-fit: cover does.
      const [width, height] = [image.naturalWidth || layer.width, image.naturalHeight || layer.height]
      const scale = Math.max(layer.width / width, layer.height / height)
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, (layer.width - width * scale) / 2, (layer.height - height * scale) / 2, width * scale, height * scale)
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, index, layer.width, layer.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, sheet)
      blurry = true
    },

    draw(scene, look, extra) {
      const lean = leanOf(scene)
      const pivot = scene.pivot ?? 0
      const list = scene.cards
        .filter(card => (card.opacity ?? 1) > 0.002)
        .map(card => ({ card, depth: leaned([card.x, card.y, card.z], lean, pivot)[2] }))
        // From the back to the front, so the soft edges fall over what is behind them.
        .sort((a, b) => a.depth - b.depth)
      if (data.length < list.length * FLOATS) data = new Float32Array(list.length * FLOATS * 2)
      list.forEach(({ card }, index) => {
        const [lift, focused] = extra(card)
        data.set([
          card.x, card.y, card.z, card.slope ?? 0,
          card.yaw ?? 0, card.pitch ?? 0, card.width, card.height,
          card.bendX ?? 0, card.bendY ?? 0, card.image, card.opacity ?? 1,
          lift, focused,
        ], index * FLOATS)
      })
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (!texture || list.length === 0) return
      if (blurry) gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
      blurry = false
      gl.bindBuffer(gl.ARRAY_BUFFER, cards)
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, list.length * FLOATS), gl.DYNAMIC_DRAW)
      gl.uniformMatrix3fv(at('lean'), false, lean)
      gl.uniform2f(at('view'), look.width, look.height)
      gl.uniform2f(at('screen'), canvas.width, canvas.height)
      gl.uniform1f(at('pivot'), pivot)
      gl.uniform1f(at('eye'), look.eye)
      gl.uniform1f(at('far'), Math.max(1, scene.far ?? 1e9))
      gl.uniform1f(at('dim'), look.dim)
      gl.uniform1f(at('edge'), look.edge)
      gl.uniform1f(at('rounding'), look.rounding)
      gl.uniform3fv(at('fade'), look.fade)
      gl.uniform3fv(at('focus'), look.focus)
      gl.drawElementsInstanced(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0, list.length)
    },

    destroy() {
      gl.deleteTexture(texture)
      for (const buffer of [grid, order, cards]) gl.deleteBuffer(buffer)
      gl.deleteVertexArray(setup)
      gl.deleteProgram(program)
      // Browsers allow about 16 drawings on a page, so give this one back at once.
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
