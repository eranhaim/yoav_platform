import { Environment, Lightformer } from '@react-three/drei'
import type { ThreeElements } from '@react-three/fiber'
import * as THREE from 'three'

// Shared 3D parts of the Elite theme: warm gallery light, polished gold, and the Bitcoin coin.
// Everything is built in code. Nothing is loaded from the network.

export const EL = {
  page: '#f8f4ec',
  gold: '#d9ad4f',
  goldDeep: '#a87a22',
  navy: '#141c33',
  emerald: '#0f7a57',
  btc: '#f7931a',
}

/** Gallery light: soft top panels, a warm side, a cool side. Built from light panels, no HDR file. */
export function Gallery({ intensity = 1 }: { intensity?: number }) {
  return (
    <>
      <ambientLight intensity={0.55 * intensity} />
      <directionalLight position={[3, 8, 6]} intensity={1.5 * intensity} color="#fff6e6" />
      <directionalLight position={[-6, 3, -2]} intensity={0.5 * intensity} color="#cfe0ff" />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={4} position={[0, 5, 3]} scale={[10, 2, 1]} color="#ffffff" />
        <Lightformer form="rect" intensity={2.6} position={[-6, 1, 2]} rotation-y={Math.PI / 2} scale={[6, 4, 1]} color="#ffe2a8" />
        <Lightformer form="rect" intensity={1.6} position={[6, 1, 1]} rotation-y={-Math.PI / 2} scale={[6, 4, 1]} color="#dfe8ff" />
        <Lightformer form="ring" intensity={3} position={[0, 0, -6]} scale={6} color="#ffd27a" />
        <Lightformer form="rect" intensity={1.2} position={[0, -5, 0]} rotation-x={-Math.PI / 2} scale={[10, 10, 1]} color="#f3e6cc" />
      </Environment>
    </>
  )
}

/** Draws one coin face: rim, ring of dots and the Bitcoin "B" with its two bars, tilted as on the logo. */
function drawFace(ctx: CanvasRenderingContext2D, s: number, light: string, dark: string, mid: string) {
  const c = s / 2
  ctx.fillStyle = mid
  ctx.fillRect(0, 0, s, s)
  // raised rim
  ctx.fillStyle = light
  ctx.beginPath()
  ctx.arc(c, c, s * 0.5, 0, Math.PI * 2)
  ctx.arc(c, c, s * 0.44, 0, Math.PI * 2, true)
  ctx.fill()
  // dotted ring
  ctx.fillStyle = dark
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2
    ctx.beginPath()
    ctx.arc(c + Math.cos(a) * s * 0.405, c + Math.sin(a) * s * 0.405, s * 0.008, 0, Math.PI * 2)
    ctx.fill()
  }
  // the symbol, raised
  ctx.save()
  ctx.translate(c, c)
  ctx.rotate((14 * Math.PI) / 180)
  ctx.fillStyle = light
  ctx.font = `900 ${Math.round(s * 0.5)}px Georgia, 'Times New Roman', serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('B', s * 0.01, s * 0.02)
  const bw = s * 0.032
  const bh = s * 0.09
  for (const x of [-s * 0.06, s * 0.035]) {
    ctx.fillRect(x - bw / 2, -s * 0.215 - bh / 2, bw, bh)
    ctx.fillRect(x - bw / 2, s * 0.235 - bh / 2, bw, bh)
  }
  ctx.restore()
}

let faceCache: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null
/** The coin face textures, made once on a canvas. */
export function coinFace() {
  if (faceCache) return faceCache
  const make = (light: string, dark: string, mid: string, srgb: boolean) => {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 512
    drawFace(cv.getContext('2d')!, 512, light, dark, mid)
    const t = new THREE.CanvasTexture(cv)
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    return t
  }
  faceCache = {
    map: make('#ffe7a6', '#9c6d1b', '#e2b457', true),
    bump: make('#ffffff', '#202020', '#6a6a6a', false),
  }
  return faceCache
}

let coinGeo: THREE.CylinderGeometry | null = null
let coinMats: THREE.Material[] | null = null
/** One geometry and one material set for every coin on the page. */
export function coinParts() {
  if (!coinGeo) {
    coinGeo = new THREE.CylinderGeometry(1, 1, 0.14, 72, 1)
    // stand the coin up: faces look along z
    coinGeo.rotateX(Math.PI / 2)
  }
  if (!coinMats) {
    const { map, bump } = coinFace()
    const edge = new THREE.MeshStandardMaterial({ color: '#d6a447', metalness: 1, roughness: 0.32 })
    const face = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.6, metalness: 1, roughness: 0.22, color: '#ffffff' })
    coinMats = [edge, face, face]
  }
  return { geo: coinGeo, mats: coinMats }
}

/** A Bitcoin coin, radius 1 before scaling, faces along z. */
export function Coin(props: ThreeElements['group']) {
  const { geo, mats } = coinParts()
  return (
    <group {...props}>
      <mesh geometry={geo} material={mats} />
    </group>
  )
}

export const gold = () => new THREE.MeshStandardMaterial({ color: EL.gold, metalness: 1, roughness: 0.25 })

let shadowTex: THREE.CanvasTexture | null = null
/** A soft round shadow on the floor: one textured plane, much cheaper than a shadow pass. */
export function SoftShadow({ size = 3.4, opacity = 0.32, ...props }: { size?: number; opacity?: number } & ThreeElements['mesh']) {
  if (!shadowTex) {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 128
    const ctx = cv.getContext('2d')!
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, 'rgba(70,50,15,1)')
    g.addColorStop(0.45, 'rgba(70,50,15,0.45)')
    g.addColorStop(1, 'rgba(70,50,15,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
    shadowTex = new THREE.CanvasTexture(cv)
  }
  return (
    <mesh rotation-x={-Math.PI / 2} {...props}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial map={shadowTex} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}
