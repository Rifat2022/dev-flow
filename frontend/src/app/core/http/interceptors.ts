import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { ErrorService } from '../error/error.service';
import { SILENT } from './http-context';

const AUTH_URLS = ['/api/auth/login', '/api/auth/register', '/api/auth/refresh', '/api/auth/logout'];

/**
 * 1. Sends cookies with every API call.
 * 2. On 401, refreshes the token once and replays the request.
 * 3. Any other error is shown in the global error popup (unless the request is SILENT).
 */
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const errors = inject(ErrorService);
  const request = req.clone({ withCredentials: true });

  return next(request).pipe(
    catchError((err: HttpErrorResponse) => {
      const isAuthUrl = AUTH_URLS.some(u => req.url.startsWith(u));

      if (err.status === 401 && !isAuthUrl) {
        return auth.refresh().pipe(
          switchMap(() => next(request)),
          catchError(refreshErr => {
            if (auth.isLoggedIn()) auth.sessionEnded();
            return throwError(() => refreshErr);
          }),
        );
      }

      if (!req.context.get(SILENT)) errors.showHttp(err);
      return throwError(() => err);
    }),
  );
};
