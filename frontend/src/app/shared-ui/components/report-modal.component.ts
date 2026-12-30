import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { AuthStore } from '../../core/auth/auth.store';
import { FeedbackSubmissionDto } from '../../core/models/api.models';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-report-modal',
  standalone: true,
  imports: [FormsModule],
  template: `
    <button type="button"
            aria-label="Report Issue"
            title="Report Issue or Feedback"
            class="btn btn-primary btn-sm rounded-full shadow-xl fixed bottom-20 md:bottom-5 right-3 md:right-5 z-30 px-2.5 md:px-3.5"
            [class.hidden]="isChatRoute()"
            [class.md:inline-flex]="isChatRoute()"
            (click)="open.set(true)">
      <span>🐞</span>
      <span class="hidden md:inline">Report Issue</span>
    </button>

    @if (open()) {
      <div class="modal modal-open z-50">
        <div class="modal-box max-w-lg">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-bold text-lg">Report Issue or Send Feedback</h3>
            <button type="button" class="btn btn-xs btn-ghost" (click)="open.set(false)">✕</button>
          </div>

          <div class="space-y-3">
            <div class="form-control">
              <label class="label"><span class="label-text text-xs font-semibold">Category</span></label>
              <select class="select select-bordered select-sm w-full" [(ngModel)]="category">
                <option value="Bug">Bug / Issue</option>
                <option value="Feature">Feature Suggestion</option>
                <option value="Chat">Chat &amp; Messages</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div class="form-control">
              <label class="label"><span class="label-text text-xs font-semibold">Description</span></label>
              <textarea class="textarea textarea-bordered w-full h-24" [(ngModel)]="description"
                        placeholder="Describe what happened or what we should improve..."></textarea>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label class="label"><span class="label-text text-xs">Screenshots (max 3, ≤200 KB each)</span></label>
                <input type="file" accept="image/*" multiple class="file-input file-input-bordered file-input-xs w-full"
                       (change)="onImagesSelected($event)" />
                @if (images.length > 0) {
                  <div class="flex gap-2 mt-2 flex-wrap">
                    @for (img of images; track $index) {
                      <div class="badge badge-outline gap-1 text-xs">
                        {{ img.name }}
                        <button type="button" (click)="removeImage($index)">✕</button>
                      </div>
                    }
                  </div>
                }
              </div>

              <div>
                <label class="label"><span class="label-text text-xs">Screen Recording (max 1, ≤25 MB)</span></label>
                <input type="file" accept="video/*" class="file-input file-input-bordered file-input-xs w-full"
                       (change)="onVideoSelected($event)" />
                @if (video) {
                  <div class="badge badge-outline gap-1 text-xs mt-2">
                    {{ video.name }}
                    <button type="button" (click)="video = null">✕</button>
                  </div>
                }
              </div>
            </div>
          </div>

          <div class="modal-action">
            <button type="button" class="btn btn-ghost btn-sm" (click)="open.set(false)">Close</button>
            <button type="button" class="btn btn-primary btn-sm" [disabled]="submitting()" (click)="submit()">
              {{ submitting() ? 'Submitting...' : 'Submit Report' }}
            </button>
          </div>
        </div>
      </div>
    }
  `
})
export class ReportModalComponent {
  private readonly api = inject(PortalApiService);
  private readonly auth = inject(AuthStore);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly isChatRoute = signal(this.router.url.startsWith('/chat'));
  readonly open = signal(false);

  constructor() {
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.isChatRoute.set(e.urlAfterRedirects.startsWith('/chat')));
  }
  readonly submitting = signal(false);
  category = 'Bug';
  description = '';
  images: File[] = [];
  video: File | null = null;

  onImagesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    for (const file of files) {
      if (this.images.length >= 3) {
        this.toast.warning('Maximum 3 images allowed.');
        break;
      }
      if (file.size > 200 * 1024) {
        this.toast.error(`${file.name} exceeds 200 KB.`);
        continue;
      }
      this.images.push(file);
    }
    input.value = '';
  }

  onVideoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      this.toast.error(`${file.name} exceeds 25 MB.`);
      return;
    }
    this.video = file;
    input.value = '';
  }

  removeImage(idx: number): void {
    this.images.splice(idx, 1);
  }

  submit(): void {
    if (!this.description.trim()) {
      this.toast.warning('Please enter a description.');
      return;
    }

    const fd = new FormData();
    fd.append('username', this.auth.username() || 'Anonymous');
    fd.append('category', this.category);
    fd.append('description', this.description.trim());
    for (const img of this.images) fd.append('images', img);
    if (this.video) fd.append('video', this.video);

    this.submitting.set(true);
    this.api.postForm<FeedbackSubmissionDto>(ApiEndpoints.feedback.base, fd).subscribe((res) => {
      this.submitting.set(false);
      if (res.success) {
        this.toast.success(res.message || 'Feedback submitted!');
        this.description = '';
        this.images = [];
        this.video = null;
        this.open.set(false);
      } else {
        this.toast.error(res.message || 'Could not submit feedback.');
      }
    });
  }
}
