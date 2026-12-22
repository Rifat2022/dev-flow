import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Signed-in users only. Add `data: { permission: 'x.y' }` to a route to require a permission too. */
export const authGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isLoggedIn()) return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });

  const permission = route.data?.['permission'] as string | undefined;
  if (permission && !auth.has(permission)) return router.createUrlTree(['/forbidden']);
  return true;
};

/** Login/register pages: send signed-in users to the dashboard. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isLoggedIn() ? inject(Router).createUrlTree(['/']) : true;
};
