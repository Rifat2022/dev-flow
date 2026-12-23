import { Component, ElementRef, effect, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SliderModule } from 'primeng/slider';

/**
 * Square crop area with a round guide. Drag the photo to move it, use the slider or the mouse wheel to zoom.
 * The photo always covers the whole area, so the result never has empty corners.
 * Call crop() to get the chosen part as a square JPEG.
 */
@Component({
  selector: 'app-avatar-cropper',
  imports: [FormsModule, SliderModule],
  template: `
    <div class="flex flex-col items-center gap-4">
      <div #stage class="relative overflow-hidden rounded-2xl bg-surface-900 touch-none select-none cursor-grab active:cursor-grabbing"
           [style.width.px]="size" [style.height.px]="size"
           (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="up($event)"
           (wheel)="wheel($event)">
        @if (url()) {
          <img [src]="url()" alt="" draggable="false" class="absolute max-w-none pointer-events-none"
               [style.left.px]="x()" [style.top.px]="y()" [style.width.px]="natW * scale()" [style.height.px]="natH * scale()"
               (load)="loaded($event)" (error)="failed.set(true)" />
        }
        <!-- Darken everything outside the circle that becomes the profile photo. -->
        <div class="absolute inset-0 pointer-events-none rounded-full" style="box-shadow: 0 0 0 999px rgba(0,0,0,.55)"></div>
        <div class="absolute inset-0 pointer-events-none rounded-full border-2 border-white/80"></div>
        @if (failed()) {
          <div class="absolute inset-0 flex items-center justify-center text-center text-white text-sm p-6">
            This file can't be shown. Choose a JPEG, PNG or WebP photo.
          </div>
        }
      </div>
      <div class="flex items-center gap-3 w-full" [style.maxWidth.px]="size">
        <i class="pi pi-image text-xs muted"></i>
        <p-slider class="flex-1" [min]="1" [max]="4" [step]="0.01" [ngModel]="zoom()" (ngModelChange)="setZoom($event)" [disabled]="!ready()" />
        <i class="pi pi-image text-lg muted"></i>
      </div>
      <p class="text-xs muted m-0">Drag to move · scroll or slide to zoom</p>
    </div>
  `,
})
export class AvatarCropperComponent {
  readonly file = input<File | null>(null);
  readonly size = 280;

  private stage = viewChild.required<ElementRef<HTMLDivElement>>('stage');
  private img: HTMLImageElement | null = null;
  private drag: { id: number; px: number; py: number; x: number; y: number } | null = null;

  url = signal<string | null>(null);
  ready = signal(false);
  failed = signal(false);
  zoom = signal(1);
  scale = signal(1);
  x = signal(0);
  y = signal(0);
  natW = 0;
  natH = 0;

  constructor() {
    effect(onCleanup => {
      const f = this.file();
      this.ready.set(false);
      this.failed.set(false);
      if (!f) { this.url.set(null); return; }
      const u = URL.createObjectURL(f);
      this.url.set(u);
      onCleanup(() => URL.revokeObjectURL(u));
    });
  }

  loaded(e: Event) {
    this.img = e.target as HTMLImageElement;
    this.natW = this.img.naturalWidth;
    this.natH = this.img.naturalHeight;
    this.zoom.set(1);
    const s = this.baseScale();
    this.scale.set(s);
    this.x.set((this.size - this.natW * s) / 2);
    this.y.set((this.size - this.natH * s) / 2);
    this.ready.set(true);
  }

  /** Smallest scale at which the photo still fills the square. */
  private baseScale() { return this.size / Math.min(this.natW, this.natH); }

  setZoom(z: number) {
    if (!this.ready()) return;
    z = Math.min(4, Math.max(1, z));
    // Zoom around the middle of the square so the part in view stays in view.
    const c = this.size / 2;
    const old = this.scale();
    const next = this.baseScale() * z;
    const ix = (c - this.x()) / old, iy = (c - this.y()) / old;
    this.zoom.set(z);
    this.scale.set(next);
    this.place(c - ix * next, c - iy * next);
  }

  wheel(e: WheelEvent) {
    e.preventDefault();
    this.setZoom(this.zoom() * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
  }

  down(e: PointerEvent) {
    if (!this.ready()) return;
    this.stage().nativeElement.setPointerCapture(e.pointerId);
    this.drag = { id: e.pointerId, px: e.clientX, py: e.clientY, x: this.x(), y: this.y() };
  }

  move(e: PointerEvent) {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    this.place(this.drag.x + e.clientX - this.drag.px, this.drag.y + e.clientY - this.drag.py);
  }

  up(e: PointerEvent) {
    if (this.drag?.id === e.pointerId) this.drag = null;
  }

  /** Keep the photo covering the square: its edges may not move inside it. */
  private place(x: number, y: number) {
    const w = this.natW * this.scale(), h = this.natH * this.scale();
    this.x.set(Math.min(0, Math.max(this.size - w, x)));
    this.y.set(Math.min(0, Math.max(this.size - h, y)));
  }

  /** The part inside the square, as an `out` x `out` JPEG. */
  crop(out = 512): Promise<Blob | null> {
    if (!this.img || !this.ready()) return Promise.resolve(null);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = out;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff'; // transparent PNGs get a white background instead of black
    ctx.fillRect(0, 0, out, out);
    ctx.imageSmoothingQuality = 'high';
    const s = this.scale();
    ctx.drawImage(this.img, -this.x() / s, -this.y() / s, this.size / s, this.size / s, 0, 0, out, out);
    return new Promise(res => canvas.toBlob(b => res(b), 'image/jpeg', 0.9));
  }
}
