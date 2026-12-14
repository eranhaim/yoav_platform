import * as THREE from 'three'

// Shared 3D kit: a dark studio to light metal, and the Bitcoin coin as real geometry.
// The opening sting uses it live; the course artwork is rendered from it ahead of time.

export const GOLD = 0xffc45c
export const PLATINUM = 0xdcdfe4

/** A black room with softboxes. Polished metal only looks like metal when it has these to reflect. */
export function studioEnvironment(
  renderer: THREE.WebGLRenderer,
  { rim = 0xffb26b, fill = 0.9, ambient = 0x030303 }: { rim?: THREE.ColorRepresentation; fill?: number; ambient?: THREE.ColorRepresentation } = {},
): THREE.Texture {
  const room = new THREE.Scene()
  room.background = new THREE.Color(ambient)
  const made: THREE.Mesh[] = []
  const box = (w: number, h: number, at: [number, number, number], power: number, color: THREE.ColorRepresentation = 0xffffff) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }),
    )
    m.position.set(...at)
    m.lookAt(0, 0, 0)
    room.add(m)
    made.push(m)
  }
  box(7, 7, [-6, 7, 6], 13, 0xfff3e2) // key: large, high, front left
  box(1.1, 10, [9, 1, 2.5], 11) // strip: right
  box(9, 1.6, [0, -7, 4], 2.2, 0xffd9a8) // low warm bounce
  box(5, 5, [4, 4, -9], 7, rim) // rim: behind
  box(4, 4, [0, 0.5, 11], fill) // weak fill behind the camera
  const pmrem = new THREE.PMREMGenerator(renderer)
  const texture = pmrem.fromScene(room, 0.03).texture
  pmrem.dispose()
  for (const m of made) {
    m.geometry.dispose()
    ;(m.material as THREE.Material).dispose()
  }
  return texture
}

const T = 0.07 // half thickness
const FIELD = 0.046 // height of the flat field; the rim stands above it
const R_FIELD = 0.864
const B_TILT = -0.24
const B_SIZE = 0.9
const B_SHIFT = -0.03

type Pen = {
  moveTo(x: number, y: number): unknown
  lineTo(x: number, y: number): unknown
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number): unknown
  closePath(): unknown
}

function bOutline(p: Pen) {
  p.moveTo(-0.3, 0.43)
  p.lineTo(0.06, 0.43)
  p.bezierCurveTo(0.36, 0.43, 0.36, 0.04, 0.15, 0.02)
  p.bezierCurveTo(0.44, 0.02, 0.44, -0.43, 0.08, -0.43)
  p.lineTo(-0.3, -0.43)
  p.lineTo(-0.3, -0.31)
  p.lineTo(-0.19, -0.31)
  p.lineTo(-0.19, 0.31)
  p.lineTo(-0.3, 0.31)
  p.closePath()
}
function bUpperCounter(p: Pen) {
  p.moveTo(-0.05, 0.31)
  p.lineTo(0.06, 0.31)
  p.bezierCurveTo(0.19, 0.31, 0.19, 0.085, 0.06, 0.085)
  p.lineTo(-0.05, 0.085)
  p.closePath()
}
function bLowerCounter(p: Pen) {
  p.moveTo(-0.05, -0.035)
  p.lineTo(0.09, -0.035)
  p.bezierCurveTo(0.25, -0.035, 0.25, -0.31, 0.09, -0.31)
  p.lineTo(-0.05, -0.31)
  p.closePath()
}
const B_BARS: [x0: number, y0: number, x1: number, y1: number][] = [
  [-0.13, 0.38, -0.03, 0.57],
  [0.07, 0.38, 0.17, 0.57],
  [-0.13, -0.57, -0.03, -0.38],
  [0.07, -0.57, 0.17, -0.38],
]

function bGeometry(): THREE.BufferGeometry {
  const body = new THREE.Shape()
  bOutline(body)
  for (const counter of [bUpperCounter, bLowerCounter]) {
    const hole = new THREE.Path()
    counter(hole)
    body.holes.push(hole)
  }
  const bars = B_BARS.map(([x0, y0, x1, y1]) => {
    const s = new THREE.Shape()
    s.moveTo(x0, y0)
    s.lineTo(x1, y0)
    s.lineTo(x1, y1)
    s.lineTo(x0, y1)
    s.closePath()
    return s
  })
  const g = new THREE.ExtrudeGeometry([body, ...bars], {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.011,
    bevelOffset: -0.011,
    bevelSegments: 5,
    curveSegments: 22,
  })
  g.translate(B_SHIFT, 0, 0)
  g.rotateZ(B_TILT)
  g.scale(B_SIZE, B_SIZE, 1)
  g.translate(0, 0, FIELD - 0.002)
  return g
}

/** A band with real reeds (the grooves on the edge of a coin). The axis is Z. */
export function reededBand(radius: number, height: number, reeds: number, depth = 0.014): THREE.BufferGeometry {
  const seg = reeds * 2
  const g = new THREE.CylinderGeometry(radius, radius, height, seg, 1, true)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    if ((i % (seg + 1)) % 2 === 0) continue
    const k = (radius - depth) / radius
    p.setX(i, p.getX(i) * k)
    p.setZ(i, p.getZ(i) * k)
  }
  g.computeVertexNormals()
  g.rotateX(Math.PI / 2)
  return g
}

/** Maps for the flat field: fine lettering (height), a frosted finish (roughness), contact shade (colour). */
function fieldTextures() {
  const S = 1024
  const m = S / 2
  const k = S / (2 * R_FIELD) // coin units to pixels
  const make = () => {
    const c = document.createElement('canvas')
    c.width = c.height = S
    return [c, c.getContext('2d')!] as const
  }
  const arcText = (g: CanvasRenderingContext2D, text: string, r: number, size: number, top: boolean) => {
    g.font = `800 ${size * k}px "Heebo Variable", Arial, sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const step = (size * 0.86) / r
    ;[...text].forEach((ch, i) => {
      const off = (i - (text.length - 1) / 2) * step
      const a = top ? -Math.PI / 2 + off : Math.PI / 2 - off
      g.save()
      g.translate(m + Math.cos(a) * r * k, m + Math.sin(a) * r * k)
      g.rotate(top ? a + Math.PI / 2 : a - Math.PI / 2)
      g.fillText(ch, 0, 0)
      g.restore()
    })
  }
  const lettering = (g: CanvasRenderingContext2D) => {
    arcText(g, 'BITCOIN', 0.715, 0.105, true)
    arcText(g, '21 000 000', 0.715, 0.092, false)
    for (const a of [0, Math.PI]) {
      g.save()
      g.translate(m + Math.cos(a) * 0.715 * k, m)
      g.rotate(Math.PI / 4)
      g.fillRect(-0.022 * k, -0.022 * k, 0.044 * k, 0.044 * k)
      g.restore()
    }
  }
  const letterB = (g: CanvasRenderingContext2D) => {
    g.save()
    g.translate(m, m)
    g.scale(k * B_SIZE, -k * B_SIZE)
    g.rotate(B_TILT)
    g.translate(B_SHIFT, 0)
    g.beginPath()
    bOutline(g)
    g.fill()
    for (const [x0, y0, x1, y1] of B_BARS) g.fillRect(x0, y0, x1 - x0, y1 - y0)
    g.restore()
  }

  // height: mid grey is the field, white stands up
  const [hc, h] = make()
  h.fillStyle = '#808080'
  h.fillRect(0, 0, S, S)
  h.filter = 'blur(1.2px)'
  h.fillStyle = '#ffffff'
  lettering(h)
  h.strokeStyle = '#d0d0d0'
  h.lineWidth = 0.008 * k
  for (const r of [0.6, 0.574]) {
    h.beginPath()
    h.arc(m, m, r * k, 0, Math.PI * 2)
    h.stroke()
  }

  // roughness: a sandblasted field with polished lettering
  const [rc, r] = make()
  const img = r.createImageData(S, S)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 92 + Math.random() * 44
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  r.putImageData(img, 0, 0)
  r.fillStyle = '#2c2c2c'
  lettering(r)

  // colour: darker where the relief meets the field, as dirt and shade collect there
  const [cc, c] = make()
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, S, S)
  c.filter = `blur(${0.03 * k}px)`
  c.fillStyle = 'rgba(40, 22, 4, 0.55)'
  letterB(c)
  c.filter = `blur(${0.02 * k}px)`
  c.strokeStyle = 'rgba(40, 22, 4, 0.6)'
  c.lineWidth = 0.05 * k
  c.beginPath()
  c.arc(m, m, R_FIELD * k, 0, Math.PI * 2)
  c.stroke()

  const height = new THREE.CanvasTexture(hc)
  const rough = new THREE.CanvasTexture(rc)
  const shade = new THREE.CanvasTexture(cc)
  shade.colorSpace = THREE.SRGBColorSpace
  for (const t of [height, rough, shade]) t.anisotropy = 8
  return { height, rough, shade }
}

export type Coin = { group: THREE.Group; dispose: () => void }

/** A coin of radius 1 that faces +Z. Clone `group` for more coins: clones share geometry and materials. */
export function createCoin(color: THREE.ColorRepresentation = GOLD): Coin {
  const { height, rough, shade } = fieldTextures()
  const polished = new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.17 })
  const rimMat = new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.2, side: THREE.DoubleSide })
  const field = new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 1, roughnessMap: rough, bumpMap: height, bumpScale: 1.6, map: shade })
  const edgeMat = new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.3 })

  const disc = new THREE.CircleGeometry(R_FIELD + 0.002, 128)
  disc.translate(0, 0, FIELD)
  const profile: [number, number][] = [
    [R_FIELD - 0.004, FIELD - 0.004],
    [R_FIELD, FIELD],
    [0.878, FIELD + 0.006],
    [0.89, T - 0.005],
    [0.9, T],
    [0.905, T],
    [0.96, T],
    [0.966, T],
    [0.986, T - 0.007],
    [0.997, T - 0.02],
    [1, T - 0.03],
  ]
  const rim = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 160)
  rim.rotateX(Math.PI / 2)
  const letter = bGeometry()
  const bead = new THREE.SphereGeometry(0.0125, 10, 8)
  const ring = new THREE.TorusGeometry(0.632, 0.0065, 8, 180)
  ring.translate(0, 0, FIELD)
  const band = reededBand(1, 2 * (T - 0.03) + 0.002, 150)

  const side = new THREE.Group()
  const beads = new THREE.InstancedMesh(bead, polished, 84)
  const at = new THREE.Matrix4()
  for (let i = 0; i < 84; i++) {
    const a = (i / 84) * Math.PI * 2
    beads.setMatrixAt(i, at.makeTranslation(Math.cos(a) * 0.815, Math.sin(a) * 0.815, FIELD))
  }
  side.add(new THREE.Mesh(disc, field), new THREE.Mesh(rim, rimMat), new THREE.Mesh(letter, polished), new THREE.Mesh(ring, polished), beads)
  const back = side.clone()
  back.rotation.y = Math.PI
  const group = new THREE.Group()
  group.add(side, back, new THREE.Mesh(band, edgeMat))

  return {
    group,
    dispose() {
      for (const g of [disc, rim, letter, bead, ring, band]) g.dispose()
      for (const m of [polished, rimMat, field, edgeMat]) m.dispose()
      for (const t of [height, rough, shade]) t.dispose()
      beads.dispose()
    },
  }
}
