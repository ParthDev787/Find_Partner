import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { ProfilePhotoDto, UserProfileDto } from '../../core/models/api.models';
import { environment } from '../../../environments/environment';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-profile-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="max-w-4xl mx-auto space-y-6">
      <h1 class="text-2xl font-bold">My Profile &amp; Photo Gallery</h1>

      @if (profile(); as p) {
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
          <!-- Profile Form -->
          <div class="md:col-span-2 card bg-base-100 border border-base-300 shadow p-5 space-y-3">
            <h2 class="font-bold text-lg">Details (&#64;{{ p.username }})</h2>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input class="input input-bordered input-sm" [(ngModel)]="form.fullName" placeholder="Full Name" />
              <input class="input input-bordered input-sm" type="number" min="18" max="99" [(ngModel)]="form.age" placeholder="Age" />
              <select class="select select-bordered select-sm" [(ngModel)]="form.gender">
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
              <select class="select select-bordered select-sm" [(ngModel)]="form.interestedIn">
                <option value="Everyone">Everyone</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
              </select>
              <input class="input input-bordered input-sm" [(ngModel)]="form.city" placeholder="City" />
              <input class="input input-bordered input-sm" [(ngModel)]="form.occupation" placeholder="Occupation" />
            </div>
            <input class="input input-bordered input-sm w-full" [(ngModel)]="form.lookingFor" placeholder="Looking for..." />
            <textarea class="textarea textarea-bordered w-full h-24" [(ngModel)]="form.bio" placeholder="Your bio..."></textarea>

            <div>
              <div class="text-xs font-semibold mb-1.5">Interests</div>
              <div class="flex flex-wrap gap-1.5">
                @for (tag of catalog(); track tag) {
                  <button type="button" class="badge badge-lg cursor-pointer"
                          [class.badge-primary]="hasInterest(tag)"
                          [class.badge-outline]="!hasInterest(tag)"
                          (click)="toggleInterest(tag)">
                    {{ tag }}
                  </button>
                }
              </div>
            </div>

            <div class="flex justify-end pt-2">
              <button type="button" class="btn btn-primary btn-sm" (click)="saveProfile()">Save Changes</button>
            </div>
          </div>

          <!-- Photo Uploader & Moderation Status -->
          <div class="card bg-base-100 border border-base-300 shadow p-5 space-y-3">
            <div class="flex justify-between items-center">
              <h2 class="font-bold text-lg">Photos ({{ p.photos.length }}/6)</h2>
              <label class="btn btn-primary btn-xs cursor-pointer">
                + Upload
                <input type="file" accept="image/*" hidden (change)="uploadPhoto($event)" />
              </label>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              @for (ph of p.photos; track ph.encryptedPhotoId) {
                <div class="relative rounded-lg overflow-hidden border border-base-300 bg-base-200">
                  <img [src]="resolveUrl(ph.url)" class="w-full h-28 object-cover" />
                  <div class="p-1.5 flex items-center justify-between gap-1 bg-base-100">
                    @if (ph.isMain) {
                      <span class="badge badge-primary badge-xs">Main</span>
                    } @else if (!ph.isApproved) {
                      <span class="badge badge-warning badge-xs">Pending</span>
                    } @else {
                      <button type="button" class="btn btn-ghost btn-xs px-1" (click)="setMain(ph)">Set Main</button>
                    }
                    @if (!ph.isMain) {
                      <button type="button" class="btn btn-ghost btn-xs text-error px-1" (click)="deletePhoto(ph)">✕</button>
                    }
                  </div>
                </div>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `
})
export class ProfilePageComponent implements OnInit {
  private readonly api = inject(PortalApiService);
  private readonly toast = inject(ToastService);

  readonly profile = signal<UserProfileDto | null>(null);
  readonly catalog = signal<string[]>([]);

  form = {
    fullName: '', age: 24, gender: 'Other', interestedIn: 'Everyone',
    lookingFor: '', bio: '', city: '', country: 'India', occupation: '', interests: [] as string[]
  };

  ngOnInit(): void {
    this.loadProfile();
    this.api.get<string[]>(ApiEndpoints.profiles.interests).subscribe((r) => r.success && r.data && this.catalog.set(r.data));
  }

  loadProfile(): void {
    this.api.get<UserProfileDto>(ApiEndpoints.profiles.me).subscribe((r) => {
      if (r.success && r.data) {
        this.profile.set(r.data);
        this.form = {
          fullName: r.data.fullName,
          age: r.data.age,
          gender: r.data.gender,
          interestedIn: r.data.interestedIn,
          lookingFor: r.data.lookingFor,
          bio: r.data.bio,
          city: r.data.city,
          country: r.data.country,
          occupation: r.data.occupation,
          interests: [...r.data.interests]
        };
      }
    });
  }

  resolveUrl(url: string): string {
    return url.startsWith('/') ? `${environment.websiteApiBaseUrl}${url}` : url;
  }

  hasInterest(tag: string): boolean {
    return this.form.interests.includes(tag);
  }

  toggleInterest(tag: string): void {
    this.form.interests = this.hasInterest(tag)
      ? this.form.interests.filter((x) => x !== tag)
      : [...this.form.interests, tag];
  }

  saveProfile(): void {
    this.api.put<UserProfileDto>(ApiEndpoints.profiles.me, this.form).subscribe((r) => {
      if (r.success && r.data) {
        this.profile.set(r.data);
        this.toast.success('Profile updated.');
      } else {
        this.toast.error(r.message || 'Update failed.');
      }
    });
  }

  uploadPhoto(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    this.api.postForm<ProfilePhotoDto>(ApiEndpoints.profiles.photos, fd).subscribe((r) => {
      if (r.success) {
        this.toast.success(r.message || 'Photo uploaded.');
        this.loadProfile();
      } else {
        this.toast.error(r.message || 'Upload failed.');
      }
    });
  }

  setMain(ph: ProfilePhotoDto): void {
    this.api.put(ApiEndpoints.profiles.setMainPhoto(ph.encryptedPhotoId)).subscribe((r) => {
      if (r.success) { this.toast.success('Main photo updated.'); this.loadProfile(); }
      else this.toast.error(r.message || 'Failed.');
    });
  }

  deletePhoto(ph: ProfilePhotoDto): void {
    this.api.delete(ApiEndpoints.profiles.deletePhoto(ph.encryptedPhotoId)).subscribe((r) => {
      if (r.success) { this.toast.info('Photo removed.'); this.loadProfile(); }
      else this.toast.error(r.message || 'Failed.');
    });
  }
}
