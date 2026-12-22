import { Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { AuthService } from '../../core/auth/auth.service';
import { AuthLayoutComponent } from './auth-layout.component';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, ButtonModule, InputTextModule, PasswordModule, IconFieldModule, InputIconModule, AuthLayoutComponent],
  template: `
    <app-auth-layout heading="Welcome back 👋" subheading="Sign in with your email or mobile number.">
      <form [formGroup]="form" (ngSubmit)="submit()" class="flex flex-col gap-5">
        <div class="flex flex-col gap-2">
          <label for="identifier" class="font-medium text-sm">Email or mobile</label>
          <p-iconfield>
            <p-inputicon class="pi pi-user" />
            <input pInputText id="identifier" formControlName="identifier" autocomplete="username" placeholder="you@company.com or 01XXXXXXXXX" class="w-full" />
          </p-iconfield>
        </div>
        <div class="flex flex-col gap-2">
          <label for="password" class="font-medium text-sm">Password</label>
          <p-password inputId="password" formControlName="password" [feedback]="false" [toggleMask]="true" autocomplete="current-password"
                      placeholder="Your password" styleClass="w-full" inputStyleClass="w-full" />
        </div>
        <p-button type="submit" label="Sign in" icon="pi pi-arrow-right" iconPos="right" [loading]="loading()" [disabled]="form.invalid" styleClass="w-full" />
        <p class="text-center muted text-sm m-0">New here? <a routerLink="/register" class="text-primary font-semibold no-underline">Create an account</a></p>
      </form>
    </app-auth-layout>
  `,
})
export class LoginComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  returnUrl = input<string>();
  loading = signal(false);

  form = inject(FormBuilder).nonNullable.group({
    identifier: ['', Validators.required],
    password: ['', Validators.required],
  });

  submit() {
    if (this.form.invalid) return;
    this.loading.set(true);
    const { identifier, password } = this.form.getRawValue();
    this.auth.login(identifier, password).subscribe({
      next: () => this.router.navigateByUrl(this.returnUrl() || '/'),
      error: () => this.loading.set(false), // the error popup explains what went wrong
    });
  }
}
