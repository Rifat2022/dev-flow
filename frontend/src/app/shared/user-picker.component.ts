import { Component, inject, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AutoCompleteModule, AutoCompleteCompleteEvent } from 'primeng/autocomplete';
import { ApiService } from '../core/api.service';
import { UserBrief } from '../core/models';
import { AvatarComponent } from './ui';

/** Search people by name, email or mobile. Two-way binds the picked users. */
@Component({
  selector: 'app-user-picker',
  imports: [FormsModule, AutoCompleteModule, AvatarComponent],
  template: `
    <p-autocomplete [(ngModel)]="selected" [suggestions]="results" (completeMethod)="search($event)" [multiple]="multiple()"
                    optionLabel="fullName" [placeholder]="placeholder()" [forceSelection]="true" [minLength]="0" [dropdown]="false"
                    [delay]="250" appendTo="body" styleClass="w-full" inputStyleClass="w-full" [fluid]="true">
      <ng-template let-u #item>
        <div class="flex items-center gap-2">
          <app-avatar [name]="u.fullName" [src]="u.avatarUrl" [size]="1.75" />
          <div><div class="text-sm font-medium">{{ u.fullName }}</div>@if (u.designation) { <div class="text-xs muted">{{ u.designation }}</div> }</div>
        </div>
      </ng-template>
    </p-autocomplete>
  `,
})
export class UserPickerComponent {
  private api = inject(ApiService);
  multiple = input(true);
  placeholder = input('Search people...');
  exclude = input<string[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- an array when multiple, one user otherwise
  selected = model<any>([]);
  results: UserBrief[] = [];

  search(e: AutoCompleteCompleteEvent) {
    this.api.searchUsers(e.query).subscribe(users => {
      const picked = new Set([...(Array.isArray(this.selected()) ? (this.selected() as UserBrief[]).map(u => u.id) : []), ...this.exclude()]);
      this.results = users.filter(u => !picked.has(u.id));
    });
  }
}
