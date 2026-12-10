import { RoundedBox } from '@react-three/drei'
import { useFrame, type ThreeElements } from '@react-three/fiber'
import { useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { Coin, EL } from './kit'

// The host: a stylised "designer toy" figure in a tailored suit, with sunglasses and a gold watch.
// Every look setting is in HOST_LOOK, so it can be matched to the real person from photos.

export const HOST_LOOK = {
  skin: '#d9a77f',
  hair: '#17120f',
  beard: '#2a1f19',
  beardOn: true,
  shades: true,
  suit: '#18213b',
  shirt: '#fbf8f1',
  shoes: '#0c0c10',
  accent: EL.gold,
}

export type HostMood = 'idle' | 'wave' | 'flip'

/** Window pointer in -1..1, shared by every scene on the page. */
export const pointer = { x: 0, y: 0 }
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointermove',
    (e) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1
      pointer.y = -((e.clientY / window.innerHeight) * 2 - 1)
    },
    { passive: true },
  )
}

const damp = THREE.MathUtils.damp

function useMats() {
  return useMemo(() => {
    const L = HOST_LOOK
    return {
      skin: new THREE.MeshPhysicalMaterial({ color: L.skin, roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color('#ffd9c2') }),
      skinDark: new THREE.MeshStandardMaterial({ color: new THREE.Color(L.skin).multiplyScalar(0.62), roughness: 0.7 }),
      hair: new THREE.MeshStandardMaterial({ color: L.hair, roughness: 0.75 }),
      beard: new THREE.MeshStandardMaterial({ color: L.beard, roughness: 0.95 }),
      suit: new THREE.MeshPhysicalMaterial({ color: L.suit, roughness: 0.55, sheen: 0.8, sheenRoughness: 0.5, sheenColor: new THREE.Color('#5a6ea8') }),
      lapel: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(L.suit).multiplyScalar(0.7), roughness: 0.3, clearcoat: 0.6 }),
      shirt: new THREE.MeshStandardMaterial({ color: L.shirt, roughness: 0.6 }),
      shoe: new THREE.MeshPhysicalMaterial({ color: L.shoes, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 }),
      lens: new THREE.MeshPhysicalMaterial({ color: '#0b0b10', roughness: 0.05, metalness: 0.3, clearcoat: 1 }),
      gold: new THREE.MeshStandardMaterial({ color: L.accent, metalness: 1, roughness: 0.22 }),
      white: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 }),
    }
  }, [])
}

/** One arm from a shoulder pivot: sleeve, cuff and hand. `watch` adds the gold watch. */
function Arm({ side, mats, armRef, watch }: { side: 1 | -1; mats: ReturnType<typeof useMats>; armRef: RefObject<THREE.Group | null>; watch?: boolean }) {
  return (
    <group ref={armRef} position={[side * 0.6, 1.86, 0]}>
      <mesh material={mats.suit} position={[0, -0.33, 0]}>
        <capsuleGeometry args={[0.15, 0.5, 8, 16]} />
      </mesh>
      <mesh material={mats.shirt} position={[0, -0.66, 0]}>
        <cylinderGeometry args={[0.135, 0.135, 0.07, 20]} />
      </mesh>
      {watch && (
        <mesh material={mats.gold} position={[0, -0.71, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.12, 0.035, 10, 28]} />
        </mesh>
      )}
      <mesh material={mats.skin} position={[0, -0.8, 0]} scale={[1, 1.1, 0.9]}>
        <sphereGeometry args={[0.13, 20, 16]} />
      </mesh>
    </group>
  )
}

/**
 * The host. Stands with the feet at y=0, about 3.2 units tall.
 * idle: breathes and follows the pointer. flip: tosses a coin from time to time. wave: waves.
 */
export function Host({ mood = 'idle', still = false, ...props }: { mood?: HostMood; still?: boolean } & ThreeElements['group']) {
  const mats = useMats()
  const root = useRef<THREE.Group>(null)
  const torso = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const armR = useRef<THREE.Group>(null)
  const armL = useRef<THREE.Group>(null)
  const coin = useRef<THREE.Group>(null)
  const born = useRef<number | null>(null)

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime
    if (born.current === null) born.current = t
    const age = t - born.current
    const d = Math.min(dt, 0.05)
    if (!root.current || !torso.current || !head.current || !armR.current || !armL.current) return

    // entrance: rises a little and settles
    const k = still ? 1 : Math.min(1, age / 1.1)
    const ease = 1 - Math.pow(1 - k, 3)
    root.current.position.y = (1 - ease) * -0.5
    root.current.scale.setScalar(0.86 + 0.14 * ease)

    // breathing
    const br = still ? 0 : Math.sin(t * 1.6)
    torso.current.scale.set(1 + br * 0.008, 1 + br * 0.012, 1 + br * 0.008)
    torso.current.position.y = br * 0.01

    // the head follows the pointer, a little late
    const px = still ? 0.15 : pointer.x
    const py = still ? 0 : pointer.y
    head.current.rotation.y = damp(head.current.rotation.y, px * 0.55, 4, d)
    head.current.rotation.x = damp(head.current.rotation.x, -py * 0.22 + 0.04, 4, d)
    head.current.rotation.z = damp(head.current.rotation.z, (still ? 0 : Math.sin(t * 0.7) * 0.03) - px * 0.05, 3, d)

    // left arm: relaxed, swings a little; the gold watch is on it
    armL.current.rotation.z = damp(armL.current.rotation.z, 0.12 + (still ? 0 : Math.sin(t * 1.6) * 0.02), 4, d)
    armL.current.rotation.x = damp(armL.current.rotation.x, 0.05, 4, d)

    // right arm by mood
    let rx = 0.05
    let rz = -0.12
    let coinY = -10
    let spin = 0
    if (mood === 'wave' && !still) {
      const w = age % 5
      if (w < 2.2) {
        rz = -2.5
        rx = -0.2
        armR.current.rotation.y = Math.sin(w * 9) * 0.35
      } else armR.current.rotation.y = damp(armR.current.rotation.y, 0, 4, d)
    } else if (mood === 'flip') {
      rx = -1.15
      rz = -0.05
      const cycle = 3.6
      const p = still ? 0 : (age % cycle) / 1.3
      if (p < 1) {
        coinY = 4 * 1.25 * p * (1 - p)
        spin = p * Math.PI * 6
        if (p < 0.08) rx = -1.15 - 0.4 * Math.sin((p / 0.08) * Math.PI)
      } else {
        coinY = 0
        spin = 0
      }
    }
    armR.current.rotation.x = damp(armR.current.rotation.x, rx, 6, d)
    armR.current.rotation.z = damp(armR.current.rotation.z, rz, 6, d)

    if (coin.current) {
      coin.current.visible = mood === 'flip'
      coin.current.position.set(-0.6, 1.64 + coinY, 0.74)
      coin.current.rotation.set(Math.PI / 2 + spin, 0, 0)
    }
  })

  const L = HOST_LOOK
  return (
    <group {...props}>
      <group ref={root}>
        {/* legs and shoes */}
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.22, 0, 0]}>
            <mesh material={mats.suit} position={[0, 0.62, 0]}>
              <capsuleGeometry args={[0.18, 0.72, 8, 16]} />
            </mesh>
            <RoundedBox args={[0.3, 0.16, 0.5]} radius={0.07} position={[0, 0.08, 0.08]} material={mats.shoe} />
          </group>
        ))}

        <group ref={torso}>
          {/* jacket */}
          <mesh material={mats.suit} position={[0, 1.5, 0]} scale={[1, 1, 0.72]}>
            <capsuleGeometry args={[0.52, 0.6, 12, 24]} />
          </mesh>
          {/* shirt V and lapels */}
          <mesh material={mats.shirt} position={[0, 1.78, 0.34]} rotation={[0.12, 0, Math.PI]}>
            <coneGeometry args={[0.2, 0.5, 3, 1]} />
          </mesh>
          {[-1, 1].map((s) => (
            <RoundedBox key={s} args={[0.13, 0.6, 0.05]} radius={0.025} position={[s * 0.14, 1.74, 0.37]} rotation={[0.1, 0, -s * 0.36]} material={mats.lapel} />
          ))}
          {/* jacket buttons and pocket square */}
          {[1.36, 1.2].map((y) => (
            <mesh key={y} material={mats.gold} position={[0, y, 0.38]}>
              <sphereGeometry args={[0.03, 12, 10]} />
            </mesh>
          ))}
          <RoundedBox args={[0.16, 0.07, 0.03]} radius={0.01} position={[0.3, 1.66, 0.36]} rotation={[0.1, -0.25, 0.05]} material={mats.gold} />

          <Arm side={1} mats={mats} armRef={armL} watch />
          <Arm side={-1} mats={mats} armRef={armR} />

          {/* neck */}
          <mesh material={mats.skin} position={[0, 2.04, 0]}>
            <cylinderGeometry args={[0.14, 0.16, 0.22, 20]} />
          </mesh>

          {/* head */}
          <group ref={head} position={[0, 2.5, 0.02]}>
            <mesh material={mats.skin} scale={[0.92, 1.04, 0.96]}>
              <sphereGeometry args={[0.46, 40, 32]} />
            </mesh>
            {/* ears */}
            {[-1, 1].map((s) => (
              <mesh key={s} material={mats.skin} position={[s * 0.43, -0.02, -0.02]} scale={[0.5, 1, 0.8]}>
                <sphereGeometry args={[0.1, 16, 12]} />
              </mesh>
            ))}
            {/* hair: a short cut with volume on top */}
            <mesh material={mats.hair} position={[0, 0.05, -0.02]} scale={[0.95, 1.04, 0.99]}>
              <sphereGeometry args={[0.47, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.44]} />
            </mesh>
            <mesh material={mats.hair} position={[0, 0.36, 0.1]} scale={[1.25, 0.55, 0.9]} rotation={[-0.35, 0, 0]}>
              <sphereGeometry args={[0.25, 24, 16]} />
            </mesh>
            <mesh material={mats.hair} position={[0, 0.02, -0.12]} scale={[0.96, 0.98, 0.9]}>
              <sphereGeometry args={[0.47, 32, 20, Math.PI * 0.7, Math.PI * 1.6, Math.PI * 0.12, Math.PI * 0.36]} />
            </mesh>
            {/* short beard */}
            {L.beardOn && (
              <mesh material={mats.beard} position={[0, -0.03, 0.01]} scale={[0.94, 1.04, 0.97]}>
                <sphereGeometry args={[0.462, 36, 20, Math.PI * 0.02, Math.PI * 0.96, Math.PI * 0.66, Math.PI * 0.28]} />
              </mesh>
            )}
            {/* nose and smile */}
            <mesh material={mats.skin} position={[0, -0.04, 0.45]} scale={[0.8, 1, 1]}>
              <sphereGeometry args={[0.065, 16, 12]} />
            </mesh>
            <mesh material={mats.skinDark} position={[0, -0.15, 0.425]} rotation={[0.2, 0, Math.PI + 0.62]}>
              <torusGeometry args={[0.09, 0.016, 8, 20, Math.PI * 0.62]} />
            </mesh>
            {/* sunglasses */}
            {L.shades ? (
              <group position={[0, 0.07, 0.4]}>
                {[-1, 1].map((s) => (
                  <RoundedBox key={s} args={[0.25, 0.15, 0.05]} radius={0.04} position={[s * 0.15, 0, 0.03]} rotation={[0, s * 0.18, 0]} material={mats.lens} />
                ))}
                <mesh material={mats.gold} position={[0, 0.03, 0.06]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.012, 0.012, 0.08, 8]} />
                </mesh>
                {[-1, 1].map((s) => (
                  <mesh key={s} material={mats.gold} position={[s * 0.36, 0.03, -0.18]} rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[0.012, 0.012, 0.38, 8]} />
                  </mesh>
                ))}
              </group>
            ) : (
              [-1, 1].map((s) => (
                <mesh key={s} material={mats.hair} position={[s * 0.16, 0.06, 0.42]}>
                  <sphereGeometry args={[0.04, 12, 10]} />
                </mesh>
              ))
            )}
          </group>
        </group>

        {/* the coin he tosses */}
        <group ref={coin} visible={false}>
          <Coin scale={0.2} />
        </group>
      </group>
    </group>
  )
}
