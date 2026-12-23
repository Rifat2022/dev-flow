import { Component, OnInit, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { DialogModule } from 'primeng/dialog';
import { TooltipModule } from 'primeng/tooltip';
import { AvatarCropperComponent } from '../../shared/avatar-cropper.component';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { Session } from '../../core/models';
import { AvatarComponent, TimeAgoPipe } from '../../shared/ui';

/** My details, my password, and the devices where I'm signed in. */
@Component({
  selector: 'app-profile',
  imports: [FormsModule, ButtonModule, InputTextModule, PasswordModule, DialogModule, TooltipModule, AvatarComponent, AvatarCropperComponent, TimeAgoPipe],
  template: `
    <div class="grid lg:grid-cols-2 gap-4 max-w-6xl">
      <section class="card p-5">
        <div class="flex items-center gap-4 mb-5">
          <div class="relative shrink-0">
            <app-avatar [name]="profile.fullName" [src]="auth.user()?.avatarUrl" [size]="5" />
            <button type="button" (click)="openPhoto()" pTooltip="Change photo" tooltipPosition="bottom" aria-label="Change photo"
                    class="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full bg-primary text-primary-contrast border-2 border-[var(--app-card)]
                           flex items-center justify-center cursor-pointer shadow hover:brightness-110">
              <i class="pi pi-pencil text-xs"></i>
            </button>
          </div>
          <div><div class="text-xl font-bold">{{ auth.user()?.fullName }}</div><div class="muted text-sm">{{ auth.user()?.roles?.join(', ') }}</div></div>
        </div>
        <div class="flex flex-col gap-4">
          <div class="flex flex-col gap-2"><label class="text-sm font-medium">Full name</label><input pInputText [(ngModel)]="profile.fullName" /></div>
          <div class="flex flex-col gap-2"><label class="text-sm font-medium">Designation</label><input pInputText [(ngModel)]="profile.designation" placeholder="e.g. Senior Developer" /></div>
          <div class="grid sm:grid-cols-2 gap-4">
            <div class="flex flex-col gap-2"><label class="text-sm font-medium">Email</label><input pInputText type="email" [(ngModel)]="profile.email" /></div>
            <div class="flex flex-col gap-2"><label class="text-sm font-medium">Mobile</label><input pInputText type="tel" [(ngModel)]="profile.phoneNumber" /></div>
          </div>
          <p-button label="Save profile" icon="pi pi-check" (onClick)="saveProfile()" styleClass="w-full sm:w-auto" />
        </div>
      </section>

      <section class="card p-5">
        <h3 class="font-semibold m-0 mb-4">Change password</h3>
        <div class="flex flex-col gap-4">
          <p-password [(ngModel)]="pw.current" [feedback]="false" [toggleMask]="true" placeholder="Current password" styleClass="w-full" inputStyleClass="w-full" />
          <p-password [(ngModel)]="pw.next" [toggleMask]="true" placeholder="New password" styleClass="w-full" inputStyleClass="w-full" />
          <p class="text-xs muted m-0">Changing your password signs you out on every other device.</p>
          <p-button label="Update password" icon="pi pi-lock" [disabled]="!pw.current || !pw.next" (onClick)="changePassword()" styleClass="w-full sm:w-auto" />
        </div>
      </section>

      <p-dialog header="Profile photo" [visible]="photoOpen()" (visibleChange)="photoOpen.set($event)" [modal]="true"
                [draggable]="false" [style]="{ width: '24rem' }" [breakpoints]="{ '480px': '95vw' }" (onHide)="photoFile.set(null)">
        <input #picker type="file" accept="image/jpeg,image/png,image/webp" class="hidden" (change)="picked($event)" />
        @if (photoFile()) {
          <app-avatar-cropper [file]="photoFile()" />
        } @else {
          <button type="button" (click)="picker.click()" (dragover)="$event.preventDefault()" (drop)="dropped($event)"
                  class="w-full flex flex-col items-center gap-3 py-10 rounded-2xl border-2 border-dashed border-[var(--app-border)]
                         bg-transparent text-inherit cursor-pointer hover:border-primary">
            <app-avatar [name]="profile.fullName" [src]="auth.user()?.avatarUrl" [size]="5" />
            <span class="font-medium"><i class="pi pi-upload mr-1"></i> Choose a photo</span>
            <span class="text-xs muted">or drop it here · JPEG, PNG or WebP, up to 10 MB</span>
          </button>
        }
        <ng-template #footer>
          <div class="flex w-full items-center gap-2">
            @if (photoFile()) {
              <p-button label="Change" icon="pi pi-images" [text]="true" (onClick)="picker.click()" />
            } @else if (auth.user()?.avatarUrl) {
              <p-button label="Remove photo" icon="pi pi-trash" [text]="true" severity="danger" [loading]="photoSaving()" (onClick)="removePhoto()" />
            }
            <span class="flex-1"></span>
            <p-button label="Cancel" [text]="true" severity="secondary" (onClick)="photoOpen.set(false)" />
            <p-button label="Save" icon="pi pi-check" [disabled]="!photoFile()" [loading]="photoSaving()" (onClick)="savePhoto()" />
          </div>
        </ng-template>
      </p-dialog>

      <section class="card p-5 lg:col-span-2">
        <h3 class="font-semibold m-0 mb-1">Signed-in devices</h3>
        <p class="text-sm muted mt-0 mb-4">Sign out anything you don't recognise.</p>
        <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          @for (s of sessions(); track s.id) {
            <div class="rounded-2xl border border-[var(--app-border)] p-4 flex items-center gap-3" [class.!border-primary]="s.isCurrent">
              <span class="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center"><i [class]="deviceIcon(s.deviceName)"></i></span>
              <div class="flex-1 min-w-0">
                <div class="font-medium text-sm truncate">{{ s.deviceName }} @if (s.isCurrent) { <span class="chip bg-primary/10 text-primary ml-1">This device</span> }</div>
                <div class="text-xs muted truncate">{{ s.ipAddress }} · active {{ s.lastActiveAt | timeAgo }}</div>
              </div>
              @if (!s.isCurrent) { <p-button icon="pi pi-sign-out" [text]="true" [rounded]="true" severity="danger" (onClick)="revoke(s)" /> }
            </div>
          }
        </div>
      </section>
    </div>
  `,
})
export class ProfileComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(MessageService);
  private confirm = inject(ConfirmationService);
  auth = inject(AuthService);

  private cropper = viewChild(AvatarCropperComponent);

  sessions = signal<Session[]>([]);
  photoOpen = signal(false);
  photoFile = signal<File | null>(null);
  photoSaving = signal(false);
  profile = { fullName: '', designation: '', email: '', phoneNumber: '' };
  pw = { current: '', next: '' };

  ngOnInit() {
    const u = this.auth.user()!;
    this.profile = { fullName: u.fullName, designation: u.designation ?? '', email: u.email ?? '', phoneNumber: u.phoneNumber ?? '' };
    this.loadSessions();
  }

  loadSessions() { this.api.sessions().subscribe(s => this.sessions.set(s)); }

  saveProfile() {
    this.api.updateProfile({ ...this.profile, email: this.profile.email || undefined, phoneNumber: this.profile.phoneNumber || undefined })
      .subscribe(u => { this.auth.setUser(u); this.toast.add({ severity: 'success', summary: 'Profile saved' }); });
  }

  openPhoto() { this.photoFile.set(null); this.photoOpen.set(true); }

  picked(e: Event) {
    const input = e.target as HTMLInputElement;
    this.usePhoto(input.files?.[0]);
    input.value = ''; // so choosing the same file again still fires (change)
  }

  dropped(e: DragEvent) { e.preventDefault(); this.usePhoto(e.dataTransfer?.files?.[0]); }

  private usePhoto(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      this.toast.add({ severity: 'warn', summary: 'Choose a JPEG, PNG or WebP photo' });
      return;
    }
    // The cropped result sent to the server is small; this only stops huge files from freezing the page.
    if (file.size > 10 * 1024 * 1024) {
      this.toast.add({ severity: 'warn', summary: 'The photo is larger than 10 MB' });
      return;
    }
    this.photoFile.set(file);
  }

  async savePhoto() {
    const blob = await this.cropper()?.crop();
    if (!blob) return;
    this.photoSaving.set(true);
    this.api.uploadAvatar(blob).subscribe({
      next: u => {
        this.auth.setUser(u);
        this.photoSaving.set(false);
        this.photoOpen.set(false);
        this.toast.add({ severity: 'success', summary: 'Profile photo updated' });
      },
      error: () => this.photoSaving.set(false),
    });
  }

  removePhoto() {
    this.photoSaving.set(true);
    this.api.removeAvatar().subscribe({
      next: u => {
        this.auth.setUser(u);
        this.photoSaving.set(false);
        this.photoOpen.set(false);
        this.toast.add({ severity: 'success', summary: 'Profile photo removed' });
      },
      error: () => this.photoSaving.set(false),
    });
  }

  changePassword() {
    this.api.changePassword(this.pw.current, this.pw.next).subscribe(() => {
      this.pw = { current: '', next: '' };
      this.toast.add({ severity: 'success', summary: 'Password updated' });
      this.loadSessions();
    });
  }

  revoke(s: Session) {
    this.confirm.confirm({
      header: 'Sign out device?', message: `Sign out ${s.deviceName}?`,
      accept: () => this.api.revokeSession(s.id).subscribe(() => this.loadSessions()),
    });
  }

  deviceIcon(name: string) { return /Android|iOS/.test(name) ? 'pi pi-mobile' : 'pi pi-desktop'; }
}
