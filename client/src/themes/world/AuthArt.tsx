import { lazy } from 'react'
import { IslandArt } from './IslandArt'
import { Stage } from './Stage'

const AuthCanvas = lazy(() => import('./scene/AuthCanvas'))

/** A small corner of the island that turns, with one figure on its path. */
export default function AuthArt() {
  return (
    <div className="w-auth">
      <div className="w-sky" aria-hidden="true">
        <span className="w-cloud w-cloud--a" />
        <span className="w-cloud w-cloud--c" />
      </div>
      <Stage
        className="w-auth__stage"
        fallback={<IslandArt className="w-auth__art" />}
        scene={({ active, onReady }) => <AuthCanvas active={active} onReady={onReady} />}
      />
    </div>
  )
}
