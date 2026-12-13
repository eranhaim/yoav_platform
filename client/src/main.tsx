import { isAdminPath } from './routing'

// The back office loads its own bundle; everything else is the member app.
if (isAdminPath(window.location.pathname)) void import('./admin/main')
else void import('./app/main')
