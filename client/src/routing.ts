// Two bundles share the site: the member app (src/app) and the back office (src/admin).
// A move between them is a full page load, so their styles never mix.
export function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/')
}
