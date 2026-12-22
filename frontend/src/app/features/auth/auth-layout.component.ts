import { Component, input } from '@angular/core';

/** Split screen for login/register: a gradient story on the left (desktop), the form on the right. */
@Component({
  selector: 'app-auth-layout',
  template: `
    <div class="min-h-dvh grid lg:grid-cols-2">
      <section class="hidden lg:flex relative overflow-hidden bg-gradient text-white p-12 flex-col justify-between">
        <div class="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-white/10 blur-2xl"></div>
        <div class="absolute bottom-0 -left-20 w-80 h-80 rounded-full bg-white/10 blur-2xl"></div>
        <div class="flex items-center gap-3 relative">
          <div class="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center text-xl"><i class="pi pi-sparkles"></i></div>
          <span class="text-2xl font-bold">DevFlow</span>
        </div>
        <div class="relative max-w-md">
          <h2 class="text-4xl font-bold leading-tight m-0">Plan, build, test and ship — together.</h2>
          <p class="text-white/80 mt-4 text-lg">One calm place for your team's tasks, sprints, chat, files and reports.</p>
          <div class="grid grid-cols-2 gap-3 mt-8">
            @for (f of features; track f.text) {
              <div class="rounded-2xl bg-white/10 backdrop-blur p-4 flex items-center gap-3"><i [class]="f.icon + ' text-xl'"></i><span class="text-sm">{{ f.text }}</span></div>
            }
          </div>
        </div>
        <div class="text-white/60 text-sm relative">© {{ year }} DevFlow</div>
      </section>

      <section class="flex items-center justify-center p-5 sm:p-10">
        <div class="w-full max-w-md">
          <div class="lg:hidden flex items-center gap-3 mb-8">
            <div class="w-10 h-10 rounded-xl bg-gradient text-white flex items-center justify-center"><i class="pi pi-sparkles"></i></div>
            <span class="text-xl font-bold text-gradient">DevFlow</span>
          </div>
          <h1 class="text-3xl font-bold m-0 tracking-tight">{{ heading() }}</h1>
          <p class="muted mt-2 mb-8">{{ subheading() }}</p>
          <ng-content />
        </div>
      </section>
    </div>
  `,
})
export class AuthLayoutComponent {
  heading = input('');
  subheading = input('');
  year = new Date().getFullYear();
  features = [
    { icon: 'pi pi-th-large', text: 'Drag & drop board' },
    { icon: 'pi pi-comments', text: 'Team & group chat' },
    { icon: 'pi pi-chart-line', text: 'Live reports' },
    { icon: 'pi pi-shield', text: 'Roles & permissions' },
  ];
}
