import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, signal } from '@angular/core';
import { ApiError } from '../models';

export interface ErrorPopup {
  title: string;
  message: string;
  details: string[];
  icon: string;
  tone: 'danger' | 'warn' | 'info';
}

/** The one place errors are shown. Any code can call show(); HTTP errors arrive here from the interceptor. */
@Injectable({ providedIn: 'root' })
export class ErrorService {
  readonly current = signal<ErrorPopup | null>(null);

  show(message: string, title = 'Something went wrong', details: string[] = []) {
    this.current.set({ title, message, details, icon: 'pi pi-exclamation-triangle', tone: 'danger' });
  }

  showHttp(err: HttpErrorResponse) {
    const body = err.error as ApiError | null;
    const message = body?.message ?? this.fallback(err.status);
    const details = body?.errors ? Object.values(body.errors).flat() : [];
    const [title, icon, tone] = this.describe(err.status, body?.code);
    this.current.set({ title, message, details: details.filter(d => d !== message), icon, tone });
  }

  close() { this.current.set(null); }

  private describe(status: number, code?: string): [string, string, ErrorPopup['tone']] {
    if (status === 0) return ['No connection', 'pi pi-wifi', 'warn'];
    if (status === 400 && code === 'validation') return ['Please check the form', 'pi pi-pencil', 'warn'];
    if (status === 400) return ['Action not allowed', 'pi pi-info-circle', 'warn'];
    if (status === 403) return ['Access denied', 'pi pi-lock', 'warn'];
    if (status === 404) return ['Not found', 'pi pi-search', 'info'];
    if (status === 409) return ['Conflict', 'pi pi-sync', 'warn'];
    if (status === 413) return ['File too large', 'pi pi-file', 'warn'];
    if (status === 429) return ['Slow down', 'pi pi-clock', 'warn'];
    return ['Something went wrong', 'pi pi-exclamation-triangle', 'danger'];
  }

  private fallback(status: number): string {
    if (status === 0) return 'Cannot reach the server. Check your internet connection and try again.';
    if (status === 413) return 'The file is larger than 200 MB.';
    return 'An unexpected error occurred. Please try again.';
  }
}
