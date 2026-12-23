import { Component, Pipe, PipeTransform, computed, effect, input, signal, untracked } from '@angular/core';

/** Round avatar: the photo if there is one, otherwise initials on a color picked from the name. */
@Component({
  selector: 'app-avatar',
  template: `
    @if (src() && !broken()) {
      <img [src]="src()" [alt]="name()" class="rounded-full object-cover" [style.width.rem]="size()" [style.height.rem]="size()" (error)="broken.set(true)" />
    } @else {
      <span class="rounded-full inline-flex items-center justify-center font-semibold text-white shrink-0 select-none"
            [style.width.rem]="size()" [style.height.rem]="size()" [style.fontSize.rem]="size() * 0.4"
            [style.background]="color()" [title]="name()">{{ initials() }}</span>
    }
    @if (online()) {
      <span class="absolute bottom-0 right-0 rounded-full bg-green-500 ring-2 ring-[var(--app-card)]" title="Online"
            [style.width.rem]="dot()" [style.height.rem]="dot()"></span>
    }
  `,
  host: { class: 'inline-flex shrink-0 relative' },
})
export class AvatarComponent {
  name = input<string>('');
  src = input<string | null | undefined>(null);
  size = input<number>(2);
  /** Shows a green dot when the user has the app open. */
  online = input(false);

  broken = signal(false);
  dot = computed(() => Math.max(0.45, this.size() * 0.3));
  // A new photo address gets a fresh chance to load.
  private resetBroken = effect(() => { this.src(); untracked(() => this.broken.set(false)); });

  initials = computed(() => this.name().split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?');
  color = computed(() => {
    const colors = ['#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316', '#10b981', '#06b6d4', '#3b82f6', '#14b8a6', '#d946ef'];
    let h = 0;
    for (const c of this.name()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const a = colors[h % colors.length], b = colors[(h >>> 3) % colors.length];
    return `linear-gradient(135deg, ${a}, ${b})`;
  });
}

/** Overlapping avatars, "+3" for the rest. */
@Component({
  selector: 'app-avatar-stack',
  imports: [AvatarComponent],
  template: `
    <div class="flex -space-x-2">
      @for (u of users().slice(0, max()); track u.id) {
        <span class="ring-2 ring-[var(--app-bg)] rounded-full"><app-avatar [name]="u.fullName" [src]="u.avatarUrl" [size]="size()" /></span>
      }
      @if (users().length > max()) {
        <span class="ring-2 ring-[var(--app-bg)] rounded-full bg-surface-200 dark:bg-surface-700 text-xs font-semibold inline-flex items-center justify-center"
              [style.width.rem]="size()" [style.height.rem]="size()">+{{ users().length - max() }}</span>
      }
    </div>
  `,
})
export class AvatarStackComponent {
  users = input<{ id: string; fullName: string; avatarUrl?: string | null }[]>([]);
  max = input(4);
  size = input(1.75);
}

/** Centered "nothing here yet" block. */
@Component({
  selector: 'app-empty',
  template: `
    <div class="flex flex-col items-center justify-center text-center gap-2 py-12 px-4">
      <div class="w-14 h-14 rounded-2xl bg-gradient text-white flex items-center justify-center text-2xl opacity-90"><i [class]="icon()"></i></div>
      <div class="font-semibold mt-1">{{ title() }}</div>
      @if (text()) { <div class="muted text-sm max-w-sm">{{ text() }}</div> }
      <ng-content />
    </div>
  `,
})
export class EmptyStateComponent {
  icon = input('pi pi-inbox');
  title = input('Nothing here yet');
  text = input<string>('');
}

@Pipe({ name: 'fileSize' })
export class FileSizePipe implements PipeTransform {
  transform(bytes?: number | null): string {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${units[i]}`;
  }
}

@Pipe({ name: 'timeAgo' })
export class TimeAgoPipe implements PipeTransform {
  transform(value?: string | Date | null): string {
    if (!value) return '';
    const s = Math.round((Date.now() - new Date(value).getTime()) / 1000);
    if (s < 45) return 'just now';
    const m = Math.round(s / 60); if (m < 60) return `${m}m ago`;
    const h = Math.round(m / 60); if (h < 24) return `${h}h ago`;
    const d = Math.round(h / 24); if (d < 7) return `${d}d ago`;
    return new Date(value).toLocaleDateString();
  }
}

/** Icon class for a file name or MIME type. */
export function fileIcon(nameOrType: string): string {
  const v = nameOrType.toLowerCase();
  if (/image|\.png|\.jpe?g|\.gif|\.webp|\.svg/.test(v)) return 'pi pi-image';
  if (/pdf/.test(v)) return 'pi pi-file-pdf';
  if (/sheet|excel|\.xlsx?|\.csv/.test(v)) return 'pi pi-file-excel';
  if (/word|\.docx?/.test(v)) return 'pi pi-file-word';
  if (/zip|rar|7z|tar/.test(v)) return 'pi pi-box';
  if (/audio|video/.test(v)) return 'pi pi-video';
  return 'pi pi-file';
}

/** Turns a Date into "yyyy-MM-dd" (local) for API date-only fields. */
export function toDateOnly(d: Date | null | undefined): string | null {
  if (!d) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
