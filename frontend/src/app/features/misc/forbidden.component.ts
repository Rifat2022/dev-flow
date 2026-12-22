import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { EmptyStateComponent } from '../../shared/ui';

@Component({
  selector: 'app-forbidden',
  imports: [RouterLink, ButtonModule, EmptyStateComponent],
  template: `
    <div class="card max-w-lg mx-auto mt-10">
      <app-empty icon="pi pi-lock" title="You don't have access to this page" text="Ask an administrator to give your role the permission for it.">
        <p-button label="Back to dashboard" icon="pi pi-home" routerLink="/dashboard" class="mt-2" />
      </app-empty>
    </div>
  `,
})
export class ForbiddenComponent {}
