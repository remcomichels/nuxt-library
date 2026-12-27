// The WebGL side of the particle image. All movement is calculated on the
// graphics card: every draw also writes where each particle is now, and the
// next draw reads that back (WebGL 2 "transform feedback").

export interface Frame {
  /** Size of the canvas, and where the image starts in it, in px. */
  width: number
  height: number
  left: number
  top: number
  imageWidth: number
  /** 0: everything is scattered. 1: every particle has landed. */
  progress: number
  scatter: number
  size: number
  /** The pointer moved in a straight line between these points, in px from the corner of the image. */
  from: { x: number, y: number }
  to: { x: number, y: number }
  radius: number
  /** Px the pointer pushes right now. 0 when there is no pointer. */
  push: number
  smoothing: number
  /** Seconds since the previous frame. */
  deltaTime: number
}

const VERTEX = `#version 300 es
precision highp float;

layout(location = 0) in vec2 home;   // place in the image, in px
layout(location = 1) in vec4 color;
layout(location = 2) in vec4 state;  // pushed away by xy px, moving at zw px per second

uniform vec4 canvas;   // width, height, left and top of the image
uniform vec4 pointer;  // from xy to zw
uniform vec4 force;    // radius, push, smoothing, deltaTime
uniform vec4 flight;   // progress, scatter, width of the image, size
uniform float ratio;   // pixel ratio of the screen

out vec4 nextState;
out vec4 tint;
out float diameter;

float random(vec2 seed) {
  return fract(sin(dot(seed, vec2(12.9898, 78.233))) * 43758.5453);
}

// A spring without bounce. Its exact solution, so it is stable at any frame rate.
vec4 follow(vec4 now, vec2 target, float speed, float time) {
  vec2 distance = now.xy - target;
  vec2 change = (now.zw + speed * distance) * time;
  float decay = exp(-speed * time);
  return vec4(target + (distance + change) * decay, (now.zw - speed * change) * decay);
}

void main() {
  float luck = random(home);
  float chance = random(home + 31.7);

  // How far is this particle from the line the pointer just drew?
  vec2 stroke = pointer.zw - pointer.xy;
  float along = clamp(dot(home - pointer.xy, stroke) / max(dot(stroke, stroke), 0.0001), 0.0, 1.0);
  vec2 away = home - pointer.xy - stroke * along;
  float near = max(0.0, 1.0 - length(away) / max(force.x, 1.0));
  near *= near;
  vec2 direction = away / max(length(away), 0.001);
  // A little sideways too, so the opening gets a loose edge.
  direction += vec2(-direction.y, direction.x) * (luck - 0.5) * 0.8;
  vec2 target = direction * near * force.y * (0.7 + 0.6 * chance);

  // Quick to make room, slow to return. 4.74 / t covers 95% of the way in t seconds.
  float slow = 4.74 / max(force.z * (0.5 + 0.5 * luck), 0.001);
  float quick = max(slow, 4.74 / 0.25);
  float pushed = force.y > 0.0 ? min(1.0, near * 2.0) : 0.0;
  nextState = follow(state, target, mix(slow, quick, pushed), force.w);

  // The flight: from left to right, but never in a neat line.
  float delay = 0.55 * mix(home.x / flight.z, chance, 0.45);
  float landed = clamp((flight.x - delay) / 0.45, 0.0, 1.0);
  float left = pow(1.0 - landed, 3.0);
  // Neighbours come from about the same direction, so they fly in streams.
  float angle = 3.0 * sin(home.x * 0.011 + home.y * 0.006) + 2.0 * sin(home.y * 0.017 - home.x * 0.004)
    + (luck - 0.5) * 1.4 + left * 1.6;
  vec2 offset = nextState.xy + vec2(cos(angle), sin(angle)) * left * flight.y * (0.25 + 0.75 * chance);

  vec2 place = canvas.zw + home + offset;
  gl_Position = vec4((place / canvas.xy * 2.0 - 1.0) * vec2(1.0, -1.0), 0.0, 1.0);

  // Particles that left their place fade out before they reach the canvas edge.
  vec2 border = min(place, canvas.xy - place);
  float inside = smoothstep(0.0, 32.0, min(border.x, border.y));
  float alpha = color.a * smoothstep(0.0, 0.5, landed) * mix(1.0, inside, smoothstep(0.0, 12.0, length(offset)));
  tint = vec4(color.rgb, 1.0) * alpha;

  diameter = flight.w * ratio;
  gl_PointSize = diameter + 1.0;
}`

const FRAGMENT = `#version 300 es
precision mediump float;
in vec4 tint;
in float diameter;
out vec4 pixel;

void main() {
  // A round dot with a soft edge of one pixel.
  float distance = length(gl_PointCoord - 0.5) * (diameter + 1.0);
  pixel = tint * clamp(diameter * 0.5 + 0.5 - distance, 0.0, 1.0);
}`

/** Null when the browser can't do this: then show the ordinary image. */
export function createParticles(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false })
  const program = gl?.createProgram()
  if (!gl || !program) return null

  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.transformFeedbackVaryings(program, ['nextState'], gl.SEPARATE_ATTRIBS)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null

  gl.useProgram(program)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const uniforms = { canvas: uniform('canvas'), pointer: uniform('pointer'), force: uniform('force'), flight: uniform('flight'), ratio: uniform('ratio') }
  const homes = gl.createBuffer()
  const colors = gl.createBuffer()
  // Two copies of the state: read one, write the other, then swap.
  const states = [gl.createBuffer(), gl.createBuffer()] as const
  const readers = states.map((state) => {
    const reader = gl.createVertexArray()
    gl.bindVertexArray(reader)
    const attribute = (index: number, buffer: WebGLBuffer | null, size: number, type: number) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.enableVertexAttribArray(index)
      gl.vertexAttribPointer(index, size, type, type === gl.UNSIGNED_BYTE, 0, 0)
    }
    attribute(0, homes, 2, gl.FLOAT)
    attribute(1, colors, 4, gl.UNSIGNED_BYTE)
    attribute(2, state, 4, gl.FLOAT)
    return reader
  })
  let count = 0
  let current = 0

  return {
    /** `places` holds x and y per particle, `rgba` its colour. */
    fill(places: Float32Array<ArrayBuffer>, rgba: Uint8Array<ArrayBuffer>): void {
      count = places.length / 2
      const upload = (buffer: WebGLBuffer | null, data: Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>, usage: number) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferData(gl.ARRAY_BUFFER, data, usage)
      }
      upload(homes, places, gl.STATIC_DRAW)
      upload(colors, rgba, gl.STATIC_DRAW)
      for (const state of states) upload(state, new Float32Array(count * 4), gl.DYNAMIC_COPY)
      gl.bindBuffer(gl.ARRAY_BUFFER, null)
    },

    draw(frame: Frame): void {
      const { width, height, from, to } = frame
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (count === 0) return
      gl.uniform4f(uniforms.canvas, width, height, frame.left, frame.top)
      gl.uniform4f(uniforms.pointer, from.x, from.y, to.x, to.y)
      gl.uniform4f(uniforms.force, frame.radius, frame.push, frame.smoothing, frame.deltaTime)
      gl.uniform4f(uniforms.flight, frame.progress, frame.scatter, frame.imageWidth, frame.size)
      gl.uniform1f(uniforms.ratio, canvas.width / width)

      const next = 1 - current
      gl.bindVertexArray(readers[current]!)
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, states[next]!)
      gl.beginTransformFeedback(gl.POINTS)
      gl.drawArrays(gl.POINTS, 0, count)
      gl.endTransformFeedback()
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null)
      current = next
    },

    /** Browsers allow only a handful of WebGL canvases, so give this one back. */
    destroy(): void {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
