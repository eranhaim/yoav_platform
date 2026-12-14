import * as THREE from 'three'

// Shared 3D kit: a dark studio to light metal. The opening sting uses it live;
// the course artwork (src/dev) is rendered with it ahead of time.

export const GOLD = 0xffc45c
export const PLATINUM = 0xdcdfe4

/** A black room with softboxes. Polished metal only looks like metal when it has these to reflect. */
export function studioEnvironment(
  renderer: THREE.WebGLRenderer,
  { rim = 0xffb26b, fill = 0.9, ambient = 0x030303, front = 0 }: { rim?: THREE.ColorRepresentation; fill?: number; ambient?: THREE.ColorRepresentation; front?: number } = {},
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
  box(4, 4, [0, 0.5, 11], fill)
  if (front) box(9, 7, [-9.5, 1.5, 7.5], front) // wide and level with the set: lights faces that stand upright // weak fill behind the camera
  const pmrem = new THREE.PMREMGenerator(renderer)
  const texture = pmrem.fromScene(room, 0.03).texture
  pmrem.dispose()
  for (const m of made) {
    m.geometry.dispose()
    ;(m.material as THREE.Material).dispose()
  }
  return texture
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
