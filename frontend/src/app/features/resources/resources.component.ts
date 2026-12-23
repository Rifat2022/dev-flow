import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { InputTextModule } from 'primeng/inputtext';
import { DialogModule } from 'primeng/dialog';
import { TextareaModule } from 'primeng/textarea';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ErrorService } from '../../core/error/error.service';
import { ProjectListItem, Resource } from '../../core/models';
import { AvatarComponent, EmptyStateComponent, FileSizePipe, TimeAgoPipe, fileIcon } from '../../shared/ui';

/** Shared project documents: anyone in the project can upload and download. */
@Component({
  selector: 'app-resources',
  imports: [FormsModule, ButtonModule, SelectModule, InputTextModule, DialogModule, TextareaModule, AvatarComponent, EmptyStateComponent, FileSizePipe, TimeAgoPipe],
  template: `
    <div class="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
      <div class="flex-1"><h2 class="page-title m-0">Shared resources</h2><p class="muted m-0 text-sm">Documents, designs and files shared with everyone in your projects.</p></div>
      <p-select [options]="projects()" [ngModel]="projectId()" (ngModelChange)="projectId.set($event); load()" optionLabel="name" optionValue="id"
                [showClear]="true" placeholder="All projects" styleClass="sm:w-56" />
      <input pInputText [(ngModel)]="search" (ngModelChange)="load()" placeholder="Search files" class="sm:w-52" />
      @if (auth.has('resources.upload')) { <p-button label="Upload" icon="pi pi-upload" (onClick)="openUpload()" /> }
    </div>

    @if (folders().length > 1) {
      <div class="flex gap-2 flex-wrap mb-3">
        @for (f of folders(); track f) {
          <button type="button" (click)="folder.set(f)" class="chip border cursor-pointer !py-1 !px-3"
                  [class]="folder() === f ? 'bg-primary text-primary-contrast border-primary' : 'bg-transparent border-[var(--app-border)] text-[var(--p-text-color)]'">
            <i class="pi pi-folder"></i>{{ f }}
          </button>
        }
      </div>
    }

    <div class="grid sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
      @for (r of visible(); track r.id) {
        <div class="card card-hover p-4 flex flex-col gap-3">
          <div class="flex items-start gap-3">
            <span class="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center text-xl shrink-0"><i [class]="icon(r.fileName)"></i></span>
            <div class="flex-1 min-w-0">
              <div class="font-semibold truncate" [title]="r.title">{{ r.title }}</div>
              <div class="text-xs muted truncate">{{ r.fileName }} · {{ r.size | fileSize }}</div>
            </div>
          </div>
          @if (r.description) { <p class="text-sm muted m-0 line-clamp-2">{{ r.description }}</p> }
          <div class="flex items-center gap-2 text-xs muted mt-auto">
            <app-avatar [name]="r.uploadedBy.fullName" [size]="1.5" />
            <span class="truncate flex-1">{{ r.uploadedBy.fullName }} · {{ r.createdAt | timeAgo }}</span>
          </div>
          <div class="flex items-center gap-1 -mb-1">
            <span class="chip bg-surface-100 dark:bg-surface-800 truncate max-w-[50%]">{{ r.projectName }}</span>
            <span class="flex-1"></span>
            <a [href]="api.resourceUrl(r.id)" class="p-button p-button-text p-button-sm no-underline"><i class="pi pi-download mr-1"></i>Download</a>
            @if (r.uploadedBy.id === auth.user()?.id) { <p-button icon="pi pi-trash" [text]="true" size="small" severity="danger" (onClick)="remove(r)" /> }
          </div>
        </div>
      } @empty {
        <div class="card sm:col-span-2 xl:col-span-3 2xl:col-span-4"><app-empty icon="pi pi-paperclip" title="No files yet" text="Upload specs, designs or any document your team needs." /></div>
      }
    </div>

    <p-dialog header="Upload resource" [(visible)]="uploadOpen" [modal]="true" [draggable]="false" [style]="{ width: '30rem' }" [breakpoints]="{ '640px': '96vw' }">
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-2"><label class="text-sm font-medium">Project *</label>
          <p-select [options]="projects()" [(ngModel)]="up.projectId" optionLabel="name" optionValue="id" placeholder="Choose project" appendTo="body" styleClass="w-full" /></div>
        <label class="border-2 border-dashed border-[var(--app-border)] rounded-2xl p-6 text-center cursor-pointer hover:border-primary">
          <i class="pi pi-cloud-upload text-3xl text-primary"></i>
          <div class="text-sm mt-2">{{ up.file ? up.file.name : 'Click to choose a file (max 200 MB)' }}</div>
          <input type="file" class="hidden" (change)="pick($event)" />
        </label>
        <input pInputText [(ngModel)]="up.title" placeholder="Title (optional, defaults to file name)" />
        <input pInputText [(ngModel)]="up.folder" placeholder="Folder (optional), e.g. Design" />
        <textarea pTextarea [(ngModel)]="up.description" rows="2" placeholder="Description (optional)"></textarea>
      </div>
      <ng-template #footer>
        <p-button label="Cancel" [text]="true" severity="secondary" (onClick)="uploadOpen = false" />
        <p-button label="Upload" icon="pi pi-upload" [loading]="uploading()" (onClick)="upload()" />
      </ng-template>
    </p-dialog>
  `,
})
export class ResourcesComponent implements OnInit {
  /** ?project=... preselects a project. */
  project = input<string>();
  api = inject(ApiService);
  auth = inject(AuthService);
  private confirm = inject(ConfirmationService);
  private toast = inject(MessageService);
  private errors = inject(ErrorService);

  icon = fileIcon;
  projects = signal<ProjectListItem[]>([]);
  resources = signal<Resource[]>([]);
  projectId = signal<string | null>(null);
  folder = signal('All');
  uploading = signal(false);
  search = '';
  uploadOpen = false;
  up = { projectId: null as string | null, file: null as File | null, title: '', folder: '', description: '' };

  folders = computed(() => ['All', ...new Set(this.resources().map(r => r.folder).filter((f): f is string => !!f))]);
  visible = computed(() => this.resources().filter(r => this.folder() === 'All' || r.folder === this.folder()));

  ngOnInit() {
    if (this.project()) this.projectId.set(this.project()!);
    this.api.projects().subscribe(p => this.projects.set(p));
    this.load();
  }

  load() { this.api.resources(this.projectId(), this.search).subscribe(r => { this.resources.set(r); this.folder.set('All'); }); }

  openUpload() {
    this.up = { projectId: this.projectId(), file: null, title: '', folder: this.folder() === 'All' ? '' : this.folder(), description: '' };
    this.uploadOpen = true;
  }

  pick(e: Event) { this.up.file = (e.target as HTMLInputElement).files?.[0] ?? null; }

  upload() {
    if (!this.up.projectId || !this.up.file) { this.errors.show('Choose a project and a file.', 'Missing information'); return; }
    this.uploading.set(true);
    this.api.uploadResource(this.up.projectId, this.up.file, this.up.title, this.up.folder, this.up.description).subscribe({
      next: () => { this.uploading.set(false); this.uploadOpen = false; this.toast.add({ severity: 'success', summary: 'File uploaded' }); this.load(); },
      error: () => this.uploading.set(false),
    });
  }

  remove(r: Resource) {
    this.confirm.confirm({
      header: 'Delete file?', message: `Delete "${r.title}"?`, acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.api.deleteResource(r.id).subscribe(() => this.load()),
    });
  }
}
