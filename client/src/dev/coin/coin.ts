import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Development only: the Bitcoin coin for the course artwork.
// The solid model (body, reeded edge, the sign, rings, beads, circuit traces) comes from Sculta: see build.mjs.
// This file gives it its metals and presses the lettering into the field.

// A plain dev-server path, not an import: the model must not become part of the production build.
const modelUrl = '/src/dev/coin/coin.glb'

const FIELD = 0.046
const R_FIELD = 0.866

/** Maps for the flat field: lettering (height), a sandblasted finish (roughness), contact shade (colour). */
function fieldTextures(relief: THREE.BufferGeometry) {
  const S = 2048
  const m = S / 2
  const k = S / (2 * R_FIELD) // coin units to pixels
  const make = () => {
    const c = document.createElement('canvas')
    c.width = c.height = S
    return [c, c.getContext('2d')!] as const
  }
  const arcText = (g: CanvasRenderingContext2D, text: string, r: number, size: number, top: boolean) => {
    g.font = `700 ${size * k}px "IBM Plex Sans Hebrew", Arial, sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const step = (size * 0.9) / r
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
    arcText(g, 'BITCOIN', 0.722, 0.092, true)
    arcText(g, 'PEER TO PEER', 0.722, 0.066, false)
  }

  // height: mid grey is the field, white stands up
  const [hc, h] = make()
  h.fillStyle = '#808080'
  h.fillRect(0, 0, S, S)
  h.filter = 'blur(3px)'
  h.fillStyle = '#ffffff'
  lettering(h)

  // roughness: sandblasted, with polished lettering
  const [rc, r] = make()
  const img = r.createImageData(S, S)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 118 + Math.random() * 54
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  r.putImageData(img, 0, 0)
  r.fillStyle = '#2a2a2a'
  lettering(r)

  // colour: the footprint of everything that stands on the field, blurred. Shade and dirt collect there.
  const [cc, c] = make()
  c.fillStyle = '#dcd8d0' // the field is a little deeper in tone than the polished relief
  c.fillRect(0, 0, S, S)
  const [fc, f] = make()
  f.fillStyle = 'rgba(38, 20, 4, 0.75)'
  const p = relief.attributes.position
  for (let i = 0; i < p.count; i += 3) {
    f.beginPath()
    f.moveTo(m + p.getX(i) * k, m - p.getY(i) * k)
    f.lineTo(m + p.getX(i + 1) * k, m - p.getY(i + 1) * k)
    f.lineTo(m + p.getX(i + 2) * k, m - p.getY(i + 2) * k)
    f.fill()
  }
  c.filter = `blur(${0.012 * k}px)`
  c.drawImage(fc, 0, 0)
  // a dark edge around each letter, so that the lettering reads in any light
  c.filter = `blur(${0.006 * k}px)`
  c.fillStyle = 'rgba(38, 20, 4, 0.8)'
  lettering(c)
  c.filter = 'none'
  c.fillStyle = '#fff4de'
  lettering(c)
  c.filter = `blur(${0.012 * k}px)`
  c.strokeStyle = 'rgba(38, 20, 4, 0.6)'
  c.lineWidth = 0.03 * k
  c.beginPath()
  c.arc(m, m, R_FIELD * k, 0, Math.PI * 2)
  c.stroke()

  const height = new THREE.CanvasTexture(hc)
  const rough = new THREE.CanvasTexture(rc)
  const shade = new THREE.CanvasTexture(cc)
  shade.colorSpace = THREE.SRGBColorSpace
  for (const t of [height, rough, shade]) t.anisotropy = 16
  return { height, rough, shade }
}

let model: Promise<Record<string, THREE.BufferGeometry>> | undefined
/** The parts of the Sculta model, turned so that the coin faces +Z. Parts that share a metal are merged. */
function parts() {
  model ??= new GLTFLoader().loadAsync(modelUrl).then(({ scene }) => {
    scene.updateMatrixWorld(true)
    const by: Record<string, THREE.BufferGeometry[]> = { body: [], edge: [], relief: [] }
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      let name = ''
      for (let n: THREE.Object3D | null = o; n && !name; n = n.parent) if (/^(body|edge)/.test(n.name)) name = n.name.slice(0, 4)
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
      for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a)
      g.applyMatrix4(mesh.matrixWorld).rotateX(Math.PI / 2) // glTF is Y-up; the model was built Z-up
      by[name || 'relief'].push(g)
    })
    return Object.fromEntries(Object.entries(by).map(([k, list]) => [k, mergeGeometries(list)]))
  })
  return model
}

export type Coin = { group: THREE.Group; dispose: () => void }

/** A coin of radius 1 that faces +Z. Clone `group` for more coins: clones share geometry and materials. */
export async function loadCoin(color: THREE.ColorRepresentation): Promise<Coin> {
  const { body, edge, relief } = await parts()
  const { height, rough, shade } = fieldTextures(relief)
  const polished = new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.2 })
  const reeds = new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.32, flatShading: true })
  const field = new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 1, roughnessMap: rough, bumpMap: height, bumpScale: 7, map: shade })
  const disc = new THREE.CircleGeometry(R_FIELD, 128)
  disc.translate(0, 0, FIELD + 0.0004)

  const face = new THREE.Group()
  face.add(new THREE.Mesh(disc, field), new THREE.Mesh(relief, polished))
  const back = face.clone()
  back.rotation.y = Math.PI
  const group = new THREE.Group()
  group.add(new THREE.Mesh(body, polished), new THREE.Mesh(edge, reeds), face, back)
  return {
    group,
    dispose() {
      disc.dispose()
      for (const m of [polished, reeds, field]) m.dispose()
      for (const t of [height, rough, shade]) t.dispose()
    },
  }
}
