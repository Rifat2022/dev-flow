import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { DialogModule } from 'primeng/dialog';
import { TextareaModule } from 'primeng/textarea';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../core/api.service';
import { ErrorService } from '../../core/error/error.service';
import { MyResource } from '../../core/models';
import { EmptyStateComponent, FileSizePipe, TimeAgoPipe, fileIcon } from '../../shared/ui';

/** Private files: only the owner can see, download or delete them. */
@Component({
  selector: 'app-my-resources',
  imports: [FormsModule, ButtonModule, InputTextModule, DialogModule, TextareaModule, EmptyStateComponent, FileSizePipe, TimeAgoPipe],
  template: `
    <div class="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
      <div class="flex-1">
        <h2 class="page-title m-0">My resources</h2>
        <p class="muted m-0 text-sm"><i class="pi pi-lock text-xs mr-1"></i>Your own files. Nobody else can see them.</p>
      </div>
      <input pInputText [ngModel]="search()" (ngModelChange)="search.set($event); search$.next()" placeholder="Search files" class="sm:w-52" />
      <p-button label="Upload" icon="pi pi-upload" (onClick)="openUpload()" />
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
          <div class="flex items-center gap-1 -mb-1 mt-auto">
            @if (r.folder) { <span class="chip bg-surface-100 dark:bg-surface-800 truncate max-w-[45%]"><i class="pi pi-folder"></i>{{ r.folder }}</span> }
            <span class="text-xs muted truncate">{{ r.createdAt | timeAgo }}</span>
            <span class="flex-1"></span>
            <a [href]="api.myResourceUrl(r.id)" [attr.download]="r.fileName" class="p-button p-button-text p-button-sm no-underline"><i class="pi pi-download mr-1"></i>Download</a>
            <p-button icon="pi pi-trash" [text]="true" size="small" severity="danger" (onClick)="remove(r)" />
          </div>
        </div>
      } @empty {
        <div class="card sm:col-span-2 xl:col-span-3 2xl:col-span-4">
          <app-empty icon="pi pi-folder-open" [title]="search() ? 'No matching files' : 'No files yet'" text="Keep your own notes, drafts and documents here." />
        </div>
      }
    </div>

    <p-dialog header="Upload to my resources" [(visible)]="uploadOpen" [modal]="true" [draggable]="false" [style]="{ width: '30rem' }" [breakpoints]="{ '640px': '96vw' }">
      <div class="flex flex-col gap-4">
        <label class="border-2 border-dashed border-[var(--app-border)] rounded-2xl p-6 text-center cursor-pointer hover:border-primary">
          <i class="pi pi-cloud-upload text-3xl text-primary"></i>
          <div class="text-sm mt-2">{{ up.file ? up.file.name : 'Click to choose a file (max 200 MB)' }}</div>
          <input type="file" class="hidden" (change)="pick($event)" />
        </label>
        <input pInputText [(ngModel)]="up.title" placeholder="Title (optional, defaults to file name)" />
        <input pInputText [(ngModel)]="up.folder" placeholder="Folder (optional), e.g. Drafts" />
        <textarea pTextarea [(ngModel)]="up.description" rows="2" placeholder="Description (optional)"></textarea>
      </div>
      <ng-template #footer>
        <p-button label="Cancel" [text]="true" severity="secondary" (onClick)="uploadOpen = false" />
        <p-button label="Upload" icon="pi pi-upload" [loading]="uploading()" (onClick)="upload()" />
      </ng-template>
    </p-dialog>
  `,
})
export class MyResourcesComponent implements OnInit {
  api = inject(ApiService);
  private confirm = inject(ConfirmationService);
  private toast = inject(MessageService);
  private errors = inject(ErrorService);

  icon = fileIcon;
  resources = signal<MyResource[]>([]);
  search = signal('');
  folder = signal('All');
  uploading = signal(false);
  uploadOpen = false;
  up = { file: null as File | null, title: '', folder: '', description: '' };
  search$ = new Subject<void>();

  folders = computed(() => ['All', ...new Set(this.resources().map(r => r.folder).filter((f): f is string => !!f))]);
  visible = computed(() => this.resources().filter(r => this.folder() === 'All' || r.folder === this.folder()));

  constructor() {
    this.search$.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(() => this.load());
  }

  ngOnInit() { this.load(); }

  load() {
    this.api.myResources(this.search()).subscribe(r => {
      this.resources.set(r);
      if (!this.folders().includes(this.folder())) this.folder.set('All');
    });
  }

  openUpload() {
    this.up = { file: null, title: '', folder: this.folder() === 'All' ? '' : this.folder(), description: '' };
    this.uploadOpen = true;
  }

  pick(e: Event) { this.up.file = (e.target as HTMLInputElement).files?.[0] ?? null; }

  upload() {
    if (!this.up.file) { this.errors.show('Choose a file.', 'Missing information'); return; }
    this.uploading.set(true);
    this.api.uploadMyResource(this.up.file, this.up.title, this.up.folder, this.up.description).subscribe({
      next: () => { this.uploading.set(false); this.uploadOpen = false; this.toast.add({ severity: 'success', summary: 'File uploaded' }); this.load(); },
      error: () => this.uploading.set(false),
    });
  }

  remove(r: MyResource) {
    this.confirm.confirm({
      header: 'Delete file?', message: `Delete "${r.title}"?`, acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.api.deleteMyResource(r.id).subscribe(() => { this.toast.add({ severity: 'success', summary: 'File deleted' }); this.load(); }),
    });
  }
}
