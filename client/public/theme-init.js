// Set the chosen design before the first paint (keep in step with src/theme/registry.ts).
// An external file, because the server's CSP blocks inline scripts.
;(function () {
  var ids = ['elite', 'prism', 'play', 'world']
  var t = 'elite'
  try {
    var q = new URLSearchParams(location.search).get('theme') || localStorage.getItem('ym-theme')
    if (ids.indexOf(q) >= 0) t = q
  } catch (e) {}
  document.documentElement.dataset.theme = t
})()
