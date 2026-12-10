import { Environment, Lightformer, MeshTransmissionMaterial } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'

// Shared 3D parts of the Prism theme: daylight studio lights, glass, and the flowing colour field
// that the glass refracts. Nothing is loaded from the network.

export const PALETTE = {
  page: '#f6f3ee',
  orange: '#ff5a1f',
  amber: '#ffb020',
  mint: '#20c98b',
  sky: '#3c8dff',
  cobalt: '#2440e6',
}

/** Studio light made of light panels (no HDR download). */
export function Studio({ intensity = 1 }: { intensity?: number }) {
  return (
    <>
      <ambientLight intensity={0.6 * intensity} />
      <directionalLight position={[4, 6, 5]} intensity={1.6 * intensity} />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={3} position={[0, 4, 4]} scale={[8, 2, 1]} color="#ffffff" />
        <Lightformer form="rect" intensity={2.2} position={[-5, 1, 2]} rotation-y={Math.PI / 2} scale={[6, 3, 1]} color={PALETTE.amber} />
        <Lightformer form="rect" intensity={2.2} position={[5, 0, 2]} rotation-y={-Math.PI / 2} scale={[6, 3, 1]} color={PALETTE.sky} />
        <Lightformer form="circle" intensity={2} position={[0, -4, 1]} scale={4} color={PALETTE.mint} />
        <Lightformer form="ring" intensity={2.5} position={[2, 2, -4]} scale={3} color={PALETTE.orange} />
      </Environment>
    </>
  )
}

/** Clear glass with a little rainbow at the edges. `lite` uses three's shared transmission pass (cheaper). */
export function Glass({ tint = '#ffffff', lite = false, thickness = 1.2 }: { tint?: string; lite?: boolean; thickness?: number }) {
  return (
    <MeshTransmissionMaterial
      transmissionSampler={lite}
      samples={lite ? 4 : 6}
      resolution={lite ? 256 : 512}
      thickness={thickness}
      roughness={0.06}
      ior={1.35}
      chromaticAberration={0.22}
      anisotropicBlur={0.12}
      distortion={0.25}
      distortionScale={0.4}
      temporalDistortion={0.08}
      clearcoat={1}
      attenuationDistance={2.4}
      attenuationColor={tint}
      color={tint}
      background={new THREE.Color(PALETTE.page)}
    />
  )
}

const fieldVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

// Flowing colour bands. Orange -> amber -> mint -> sky only: no mix passes through violet or grey.
// `uFade` fades the field into the page colour towards one side (where the text sits).
const fieldFragment = /* glsl */ `
uniform float uTime;
uniform vec3 uPage;
uniform vec3 c1; uniform vec3 c2; uniform vec3 c3; uniform vec3 c4;
uniform vec4 uFade; // x: fade start, y: fade end, z: diagonal slant, w: axis (0: fade along x, 1: fade downwards)
varying vec2 vUv;
vec3 ramp(float t) {
  t = clamp(t, 0.0, 1.0);
  if (t < 0.333) return mix(c1, c2, t / 0.333);
  if (t < 0.666) return mix(c2, c3, (t - 0.333) / 0.333);
  return mix(c3, c4, (t - 0.666) / 0.334);
}
void main() {
  vec2 p = vUv;
  float t = uTime * 0.12;
  float w = sin(p.x * 3.1 + t * 2.0 + sin(p.y * 2.3 - t * 1.3) * 1.4);
  w += 0.6 * sin(p.y * 4.2 - t * 1.7 + cos(p.x * 2.7 + t) * 1.2);
  w += 0.35 * sin((p.x + p.y) * 7.0 + t * 2.4);
  float band = 0.5 + 0.5 * sin(w * 1.15 + p.y * 2.2 - p.x * 1.4);
  vec3 col = ramp(band);
  // soft light streaks
  col += 0.08 * smoothstep(0.75, 1.0, sin((p.x * 1.4 - p.y) * 22.0 + t * 3.0) * 0.5 + 0.5);
  float along = mix(p.x, 1.0 - p.y, uFade.w);
  float across = mix(p.y, p.x, uFade.w);
  float edge = along + (across - 0.5) * uFade.z;
  float m = 1.0 - smoothstep(uFade.x, uFade.y, edge);
  gl_FragColor = vec4(mix(uPage, col, m), 1.0);
  #include <colorspace_fragment>
}`

/** A big plane of flowing colour behind the glass. */
export function ColorField({
  width = 16,
  height = 9,
  z = -3,
  fade = [0.42, 0.62, 0.35, 0],
  speed = 1,
}: {
  width?: number
  height?: number
  z?: number
  fade?: [number, number, number, number]
  speed?: number
}) {
  const mat = useRef<THREE.ShaderMaterial>(null)
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPage: { value: new THREE.Color(PALETTE.page) },
      c1: { value: new THREE.Color(PALETTE.orange) },
      c2: { value: new THREE.Color(PALETTE.amber) },
      c3: { value: new THREE.Color(PALETTE.mint) },
      c4: { value: new THREE.Color(PALETTE.sky) },
      uFade: { value: new THREE.Vector4(...fade) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  useFrame((_, dt) => {
    if (mat.current) mat.current.uniforms.uTime.value += dt * speed
  })
  return (
    <mesh position={[0, 0, z]}>
      <planeGeometry args={[width, height, 1, 1]} />
      <shaderMaterial ref={mat} vertexShader={fieldVertex} fragmentShader={fieldFragment} uniforms={uniforms} toneMapped={false} />
    </mesh>
  )
}
