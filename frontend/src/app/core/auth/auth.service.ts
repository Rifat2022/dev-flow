import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom, Observable, shareReplay, finalize, tap } from 'rxjs';
import { AuthResponse, CurrentUser } from '../models';
import { SILENT } from '../http/http-context';

/**
 * Holds the signed-in user. Tokens live in HttpOnly cookies set by the API,
 * so this service never sees them: it only knows who is signed in and what they may do.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  readonly user = signal<CurrentUser | null>(null);
  readonly isLoggedIn = computed(() => this.user() !== null);
  private readonly permissionSet = computed(() => new Set(this.user()?.permissions ?? []));

  private refreshing$: Observable<AuthResponse> | null = null;

  has(permission: string | undefined | null): boolean {
    return !permission || this.permissionSet().has(permission);
  }

  /** Called once on app start: restores the session from the cookie if there is one. */
  async init(): Promise<void> {
    try {
      const me = await firstValueFrom(this.http.get<CurrentUser>('/api/auth/me', { context: new HttpContext().set(SILENT, true) }));
      this.user.set(me);
    } catch {
      this.user.set(null);
    }
  }

  login(identifier: string, password: string) {
    return this.http.post<AuthResponse>('/api/auth/login', { identifier, password }).pipe(tap(r => this.user.set(r.user)));
  }

  register(body: { fullName: string; email?: string; phoneNumber?: string; password: string }) {
    return this.http.post<AuthResponse>('/api/auth/register', body).pipe(tap(r => this.user.set(r.user)));
  }

  /** One refresh at a time: parallel 401s all wait for the same call. */
  refresh(): Observable<AuthResponse> {
    this.refreshing$ ??= this.http
      .post<AuthResponse>('/api/auth/refresh', {}, { context: new HttpContext().set(SILENT, true) })
      .pipe(
        tap(r => this.user.set(r.user)),
        finalize(() => (this.refreshing$ = null)),
        shareReplay(1),
      );
    return this.refreshing$;
  }

  reloadMe() {
    return this.http.get<CurrentUser>('/api/auth/me').pipe(tap(me => this.user.set(me)));
  }

  setUser(user: CurrentUser) { this.user.set(user); }

  async logout(): Promise<void> {
    try { await firstValueFrom(this.http.post('/api/auth/logout', {}, { context: new HttpContext().set(SILENT, true) })); } catch { /* ignore */ }
    this.sessionEnded();
  }

  /** Session is gone (logout or refresh failed): clear state and go to login. */
  sessionEnded(): void {
    this.user.set(null);
    const returnUrl = this.router.url.startsWith('/login') ? undefined : this.router.url;
    this.router.navigate(['/login'], { queryParams: returnUrl && returnUrl !== '/' ? { returnUrl } : {} });
  }
}
