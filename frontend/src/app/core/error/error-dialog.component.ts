import { Component, computed, inject } from '@angular/core';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { ErrorService } from './error.service';

@Component({
  selector: 'app-error-dialog',
  imports: [DialogModule, ButtonModule],
  template: `
    <p-dialog [visible]="!!error()" (visibleChange)="!$event && errors.close()" [modal]="true" [draggable]="false"
              [closable]="true" [dismissableMask]="true" [showHeader]="false" [style]="{ width: '26rem', maxWidth: '92vw' }">
      @if (error(); as e) {
        <div class="flex flex-col items-center text-center gap-3 pt-6">
          <div class="w-14 h-14 rounded-full flex items-center justify-center text-2xl" [style.background]="bg()" [style.color]="fg()">
            <i [class]="e.icon"></i>
          </div>
          <h3 class="text-lg font-semibold m-0">{{ e.title }}</h3>
          <p class="muted m-0">{{ e.message }}</p>
          @if (e.details.length) {
            <ul class="text-left text-sm w-full m-0 pl-5 space-y-1">
              @for (d of e.details; track d) { <li>{{ d }}</li> }
            </ul>
          }
          <p-button label="OK" class="w-full mt-2" styleClass="w-full" (onClick)="errors.close()" />
        </div>
      }
    </p-dialog>
  `,
})
export class ErrorDialogComponent {
  errors = inject(ErrorService);
  error = this.errors.current;
  private colors = { danger: '#ef4444', warn: '#f59e0b', info: '#3b82f6' };
  fg = computed(() => this.colors[this.error()?.tone ?? 'danger']);
  bg = computed(() => `color-mix(in srgb, ${this.fg()} 14%, transparent)`);
}
