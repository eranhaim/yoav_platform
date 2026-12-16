// The cinema behind the member area: a dark room, a projector beam from the top, warm light that drifts
// very slowly, film grain and a vignette. All CSS (shell.css, "Backdrop"): no canvas and no frame loop,
// so it costs almost nothing and never competes with the content.

export function Backdrop() {
  return (
    <div className="bdrop" aria-hidden="true">
      <i className="bdrop__beam" />
      <i className="bdrop__glow bdrop__glow--a" />
      <i className="bdrop__glow bdrop__glow--b" />
      <i className="bdrop__glow bdrop__glow--c" />
      <i className="bdrop__grain" />
    </div>
  )
}
