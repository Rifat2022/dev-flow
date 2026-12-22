import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { SliderModule } from 'primeng/slider';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { COLOR_CHOICES, FONT_CHOICES, ThemeService } from '../core/theme/theme.service';

@Component({
  selector: 'app-appearance',
  imports: [FormsModule, ButtonModule, SliderModule, ToggleSwitchModule],
  template: `
    @let s = theme.settings();
    <div class="flex flex-col gap-6">
      <!-- Preview -->
      <div class="card p-4 flex items-center gap-3">
        <div class="w-12 h-12 rounded-2xl bg-gradient text-white flex items-center justify-center text-xl"><i class="pi pi-sparkles"></i></div>
        <div class="flex-1">
          <div class="font-semibold text-gradient">Live preview</div>
          <div class="text-sm muted">Changes apply instantly and are saved on this device.</div>
        </div>
      </div>

      <section class="flex items-center justify-between">
        <div><div class="font-semibold">Dark mode</div><div class="text-sm muted">Easier on the eyes at night</div></div>
        <p-toggleswitch [ngModel]="s.dark" (ngModelChange)="theme.update({ dark: $event })" />
      </section>

      <section>
        <div class="font-semibold mb-2">Main color</div>
        <div class="grid grid-cols-6 gap-2">
          @for (c of colors; track c.value) {
            <button type="button" [title]="c.name" (click)="theme.update({ primary: c.value })"
                    class="h-9 rounded-xl border-2 cursor-pointer flex items-center justify-center text-white"
                    [style.background]="c.value" [style.borderColor]="s.primary === c.value ? 'var(--p-text-color)' : 'transparent'">
              @if (s.primary === c.value) { <i class="pi pi-check text-xs"></i> }
            </button>
          }
        </div>
        <label class="flex items-center gap-2 mt-2 text-sm muted">Custom
          <input type="color" [ngModel]="s.primary" (ngModelChange)="theme.update({ primary: $event })" class="w-10 h-7 border-0 bg-transparent cursor-pointer" />
        </label>
      </section>

      <section>
        <div class="font-semibold mb-2">Gradient color</div>
        <div class="grid grid-cols-6 gap-2">
          @for (c of colors; track c.value) {
            <button type="button" [title]="c.name" (click)="theme.update({ accent: c.value })"
                    class="h-9 rounded-xl border-2 cursor-pointer flex items-center justify-center text-white"
                    [style.background]="'linear-gradient(135deg,' + s.primary + ',' + c.value + ')'"
                    [style.borderColor]="s.accent === c.value ? 'var(--p-text-color)' : 'transparent'">
              @if (s.accent === c.value) { <i class="pi pi-check text-xs"></i> }
            </button>
          }
        </div>
      </section>

      <section>
        <div class="font-semibold mb-2">Font</div>
        <div class="flex flex-col gap-2">
          @for (f of fonts; track f.value) {
            <button type="button" (click)="theme.update({ font: f.value })" [style.fontFamily]="f.value"
                    class="text-left px-4 py-2.5 rounded-xl border cursor-pointer bg-transparent text-[var(--p-text-color)]"
                    [class]="s.font === f.value ? 'border-primary bg-primary/10' : 'border-[var(--app-border)]'">
              {{ f.name }} <span class="muted text-sm">— The quick brown fox</span>
            </button>
          }
        </div>
      </section>

      <section>
        <div class="flex justify-between font-semibold mb-3"><span>Font size</span><span class="muted">{{ s.fontSize }}px</span></div>
        <p-slider [ngModel]="s.fontSize" (ngModelChange)="theme.update({ fontSize: $event })" [min]="12" [max]="18" [step]="1" />
      </section>

      <section>
        <div class="flex justify-between font-semibold mb-3"><span>Corner roundness</span><span class="muted">{{ s.radius }}px</span></div>
        <p-slider [ngModel]="s.radius" (ngModelChange)="theme.update({ radius: $event })" [min]="0" [max]="28" [step]="2" />
      </section>

      <p-button label="Reset to default" icon="pi pi-refresh" severity="secondary" [outlined]="true" (onClick)="theme.reset()" styleClass="w-full" />
    </div>
  `,
})
export class AppearanceComponent {
  theme = inject(ThemeService);
  colors = COLOR_CHOICES;
  fonts = FONT_CHOICES;
}
