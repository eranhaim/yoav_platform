import { HERO } from '../../pages/public/offer/core'
import { Critter } from './Critter'
import { Matrix, Sky, Tilt } from './Stage'

// The login / register side panel: one character waves hello, eyes on the pointer.

export default function AuthArt() {
  return (
    <div className="pl-auth">
      <p className="pl-auth__quote">
        {HERO.title}
        <span>{HERO.titleEnd}</span>
      </p>
      <div className="pl-auth__stage">
        <Tilt className="pl-stage__world" max={5}>
          <Sky />
          <div className="pl-floor" />
          <div className="pl-auth__matrix">
            <Matrix cols={3} rows={3} hole={8} />
          </div>
          <div className="pl-actor pl-auth__hero">
            <Critter kind="bloop" tone="green" mood="wave" seed={2} />
          </div>
          <div className="pl-actor pl-auth__pal">
            <Critter kind="pip" tone="yellow" mood="idle" seed={5} />
          </div>
        </Tilt>
      </div>
    </div>
  )
}
