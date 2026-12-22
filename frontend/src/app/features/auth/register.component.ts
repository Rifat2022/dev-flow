import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { MessageModule } from 'primeng/message';
import { AuthService } from '../../core/auth/auth.service';
import { AuthLayoutComponent } from './auth-layout.component';

/** Email or mobile: at least one is required. */
function emailOrPhone(group: AbstractControl): ValidationErrors | null {
  const { email, phoneNumber } = group.value;
  return email?.trim() || phoneNumber?.trim() ? null : { contactRequired: true };
}

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, ButtonModule, InputTextModule, PasswordModule, MessageModule, AuthLayoutComponent],
  template: `
    <app-auth-layout heading="Create your account" subheading="Use your email, your mobile number, or both.">
      <form [formGroup]="form" (ngSubmit)="submit()" class="flex flex-col gap-4">
        <div class="flex flex-col gap-2">
          <label for="fullName" class="font-medium text-sm">Full name</label>
          <input pInputText id="fullName" formControlName="fullName" autocomplete="name" placeholder="Your name" />
        </div>
        <div class="grid sm:grid-cols-2 gap-4">
          <div class="flex flex-col gap-2">
            <label for="email" class="font-medium text-sm">Email</label>
            <input pInputText id="email" type="email" formControlName="email" autocomplete="email" placeholder="you@company.com" />
          </div>
          <div class="flex flex-col gap-2">
            <label for="phone" class="font-medium text-sm">Mobile</label>
            <input pInputText id="phone" type="tel" formControlName="phoneNumber" autocomplete="tel" placeholder="01XXXXXXXXX" />
          </div>
        </div>
        @if (form.hasError('contactRequired') && (form.controls.email.touched || form.controls.phoneNumber.touched)) {
          <p-message severity="warn" size="small" text="Please enter an email or a mobile number." />
        }
        @if (form.controls.email.hasError('email') && form.controls.email.touched) {
          <p-message severity="warn" size="small" text="That email address doesn't look right." />
        }
        <div class="flex flex-col gap-2">
          <label for="password" class="font-medium text-sm">Password</label>
          <p-password inputId="password" formControlName="password" [toggleMask]="true" autocomplete="new-password"
                      placeholder="At least 8 characters, with a letter and a number" styleClass="w-full" inputStyleClass="w-full" />
        </div>
        <p-button type="submit" label="Create account" icon="pi pi-sparkles" [loading]="loading()" [disabled]="form.invalid" styleClass="w-full mt-2" />
        <p class="text-center muted text-sm m-0">Already have an account? <a routerLink="/login" class="text-primary font-semibold no-underline">Sign in</a></p>
      </form>
    </app-auth-layout>
  `,
})
export class RegisterComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  loading = signal(false);

  form = inject(FormBuilder).nonNullable.group({
    fullName: ['', [Validators.required, Validators.maxLength(120)]],
    email: ['', Validators.email],
    phoneNumber: ['', Validators.pattern(/^\+?[0-9\s-]{7,20}$/)],
    password: ['', [Validators.required, Validators.minLength(8), Validators.pattern(/^(?=.*[A-Za-z])(?=.*\d).+$/)]],
  }, { validators: emailOrPhone });

  submit() {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.loading.set(true);
    const v = this.form.getRawValue();
    this.auth.register({ fullName: v.fullName, email: v.email || undefined, phoneNumber: v.phoneNumber || undefined, password: v.password })
      .subscribe({ next: () => this.router.navigateByUrl('/'), error: () => this.loading.set(false) });
  }
}
