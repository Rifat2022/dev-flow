import { Injectable, effect, signal } from '@angular/core';
import { palette, updatePrimaryPalette } from '@primeuix/themes';

export interface ThemeSettings {
  dark: boolean;
  primary: string;   // main color (buttons, links, focus)
  accent: string;    // second color, used in gradients
  font: string;
  fontSize: number;  // px, scales the whole UI
  radius: number;    // px, card and dialog corners
  menuCollapsed: boolean;
}

export const COLOR_CHOICES = [
  { name: 'Indigo', value: '#6366f1' }, { name: 'Violet', value: '#8b5cf6' }, { name: 'Blue', value: '#3b82f6' },
  { name: 'Sky', value: '#0ea5e9' }, { name: 'Cyan', value: '#06b6d4' }, { name: 'Teal', value: '#14b8a6' },
  { name: 'Emerald', value: '#10b981' }, { name: 'Amber', value: '#f59e0b' }, { name: 'Orange', value: '#f97316' },
  { name: 'Rose', value: '#f43f5e' }, { name: 'Pink', value: '#ec4899' }, { name: 'Fuchsia', value: '#d946ef' },
];

export const FONT_CHOICES = [
  { name: 'Inter', value: "'Inter', system-ui, sans-serif" },
  { name: 'Plus Jakarta Sans', value: "'Plus Jakarta Sans', system-ui, sans-serif" },
  { name: 'Poppins', value: "'Poppins', system-ui, sans-serif" },
  { name: 'Nunito', value: "'Nunito', system-ui, sans-serif" },
  { name: 'System', value: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' },
];

const STORAGE_KEY = 'devflow.theme';

const DEFAULTS: ThemeSettings = {
  dark: window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  primary: '#6366f1',
  accent: '#d946ef',
  font: FONT_CHOICES[0].value,
  fontSize: 14,
  radius: 16,
  menuCollapsed: false,
};

/** Appearance settings: saved in the browser and applied to the whole app at once. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly settings = signal<ThemeSettings>(this.load());

  constructor() {
    effect(() => this.apply(this.settings()));
  }

  update(patch: Partial<ThemeSettings>) {
    this.settings.update(s => ({ ...s, ...patch }));
  }

  toggleDark() { this.update({ dark: !this.settings().dark }); }
  toggleMenu() { this.update({ menuCollapsed: !this.settings().menuCollapsed }); }
  reset() { this.settings.set({ ...DEFAULTS }); }

  private apply(s: ThemeSettings) {
    const root = document.documentElement;
    root.classList.toggle('app-dark', s.dark);
    root.style.setProperty('--app-font', s.font);
    root.style.setProperty('--app-radius', `${s.radius}px`);
    root.style.setProperty('--app-accent-2', s.accent);
    root.style.fontSize = `${s.fontSize}px`;
    updatePrimaryPalette(palette(s.primary) as Parameters<typeof updatePrimaryPalette>[0]);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', s.primary);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  }

  private load(): ThemeSettings {
    try {
      return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') };
    } catch {
      return { ...DEFAULTS };
    }
  }
}
