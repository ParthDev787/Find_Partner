import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { AuthStore } from '../../core/auth/auth.store';
import { ProfilePhotoDto, UserProfileDto } from '../../core/models/api.models';
import { environment } from '../../../environments/environment';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-profile-page',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="max-w-4xl mx-auto w-full flex flex-col gap-4 md:h-full md:min-h-0">
      <h1 class="text-2xl font-bold shrink-0">My Profile &amp; Photo Gallery</h1>

      @if (profile(); as p) {
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6 md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 pb-1 content-start sleek-scroll">
          <!-- Profile Form -->
          <div class="md:col-span-2 card bg-base-100 border border-base-300 shadow p-5 space-y-3">
            <h2 class="font-bold text-lg">Details (&#64;{{ p.username }})</h2>
            <div>
              <label class="label py-0.5">
                <span class="label-text text-xs font-bold">Email Address (Optional · Private)</span>
                <span class="badge badge-xs font-semibold"
                      [class.badge-success]="form.showEmailToOthers"
                      [class.badge-outline]="!form.showEmailToOthers">
                  {{ form.showEmailToOthers ? 'Visible to others' : 'Hidden from others' }}
                </span>
              </label>
              <div class="flex flex-wrap sm:flex-nowrap items-center gap-3">
                <input class="input input-bordered input-sm flex-1 w-full"
                       type="email"
                       [(ngModel)]="form.email"
                       placeholder="Add email (optional)..." />
                <label class="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-base-content/25 bg-base-100/70 cursor-pointer shrink-0">
                  <span class="text-xs font-bold whitespace-nowrap">Show to others</span>
                  <input type="checkbox"
                         class="toggle toggle-sm toggle-primary"
                         [(ngModel)]="form.showEmailToOthers" />
                </label>
              </div>
              <p class="text-[11px] opacity-60 mt-1">
                Login always uses <b>&#64;{{ p.username }}</b>. When OFF, nobody else can see your email.
              </p>
            </div>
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
              <div class="flex flex-wrap items-center gap-1.5">
                @for (tag of allInterests(); track tag) {
                  <button type="button" class="badge badge-lg cursor-pointer"
                          [class.badge-primary]="hasInterest(tag)"
                          [class.badge-outline]="!hasInterest(tag)"
                          (click)="toggleInterest(tag)">
                    {{ tag }}
                  </button>
                }

                <button type="button"
                        class="badge badge-lg bg-accent text-accent-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] hover:-translate-y-0.5 transition-transform cursor-pointer font-extrabold gap-1"
                        title="Add custom interest"
                        (click)="showAddInterest.set(!showAddInterest())">
                  <span>{{ showAddInterest() ? '✕' : '+' }}</span>
                  @if (!showAddInterest()) {
                    <span class="text-xs">Add</span>
                  }
                </button>
              </div>

              @if (showAddInterest()) {
                <div class="flex flex-wrap sm:flex-nowrap items-center gap-2 mt-2.5 max-w-sm">
                  <input class="input input-bordered input-sm flex-1"
                         [(ngModel)]="newInterest"
                         name="newInterest"
                         maxlength="30"
                         placeholder="Type an interest (e.g. Dancing, Cricket)..."
                         (keydown.enter)="$event.preventDefault(); addCustomInterest()" />
                  <button type="button" class="btn btn-primary btn-sm" (click)="addCustomInterest()">
                    + Add
                  </button>
                </div>
              }
            </div>

            <div class="flex justify-end pt-2">
              <button type="button" class="btn btn-primary btn-sm" (click)="saveProfile()">Save Changes</button>
            </div>
          </div>

          <!-- Photo Uploader (Plan-based: Basic=1, Plus=3, Gold=5 · instant approval) -->
          <div class="card bg-base-100 border border-base-300 shadow p-5 space-y-3">
            <div class="flex flex-wrap justify-between items-center gap-2">
              <div>
                <h2 class="font-bold text-lg">Photos ({{ p.photos.length }}/{{ maxPhotosAllowed() }})</h2>
                <p class="text-[11px] opacity-65">
                  {{ planLabel() }} plan · Max {{ maxPhotosAllowed() }} photo{{ maxPhotosAllowed() > 1 ? 's' : '' }}
                </p>
              </div>
              @if (p.photos.length < maxPhotosAllowed()) {
                <label class="btn btn-primary btn-xs cursor-pointer">
                  + Upload
                  <input type="file" accept="image/*" hidden (change)="uploadPhoto($event)" />
                </label>
              } @else if (planLabel() !== 'GOLD') {
                <a routerLink="/subscriptions" class="btn btn-accent btn-xs rounded-lg">Upgrade ↑</a>
              } @else {
                <span class="badge badge-outline badge-xs font-bold">Max 5/5</span>
              }
            </div>

            <div class="text-[11px] opacity-65 rounded-xl bg-base-200/70 px-3 py-1.5 flex items-center justify-between gap-2">
              <span>Basic: 1 · Plus: 3 · Gold: 5 photos</span>
              @if (planLabel() !== 'GOLD') {
                <a routerLink="/subscriptions" class="link link-primary font-bold">Plans →</a>
              }
            </div>

            @if (isOverPhotoLimit()) {
              <div class="alert alert-warning text-xs p-2.5 rounded-xl border border-base-content/40">
                <span>
                  <b>Plan downgraded:</b> You have <b>{{ p.photos.length }}</b> saved photos, but <b>{{ planLabel() }}</b> allows <b>{{ maxPhotosAllowed() }}</b>.
                  All photos stay visible, but changing <b>Main</b> is locked until you remove extra photos (or remove all and upload a new Main photo) or upgrade.
                </span>
              </div>
            }

            <div class="grid grid-cols-2 gap-2.5">
              @for (ph of p.photos; track ph.encryptedPhotoId) {
                <div class="relative rounded-lg overflow-hidden border border-base-300 bg-base-200">
                  <img [src]="resolveUrl(ph.url)" class="w-full h-28 object-cover" />
                  <div class="p-1.5 flex items-center justify-between gap-1 bg-base-100">
                    @if (ph.isMain) {
                      <span class="badge badge-primary badge-xs">Main</span>
                    } @else if (isOverPhotoLimit()) {
                      <button type="button"
                              class="btn btn-ghost btn-xs px-1 opacity-55"
                              title="Locked while over plan photo limit — remove extra photos or upgrade"
                              (click)="setMain(ph)">
                        🔒 Main
                      </button>
                    } @else {
                      <button type="button" class="btn btn-ghost btn-xs px-1" (click)="setMain(ph)">Set Main</button>
                    }
                    @if (!ph.isMain || isOverPhotoLimit() || p.photos.length === 1) {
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
  readonly auth = inject(AuthStore);
  private readonly toast = inject(ToastService);

  readonly profile = signal<UserProfileDto | null>(null);
  readonly catalog = signal<string[]>([]);
  readonly showAddInterest = signal(false);

  newInterest = '';

  form = {
    fullName: '', age: 24, gender: 'Other', interestedIn: 'Everyone',
    lookingFor: '', bio: '', city: '', country: 'India', occupation: '',
    interests: [] as string[], email: '', showEmailToOthers: false
  };

  planLabel(): string {
    return (this.profile()?.planCode || 'FREE').toUpperCase();
  }

  maxPhotosAllowed(): number {
    const p = this.profile();
    if (p?.maxPhotos && p.maxPhotos > 0) return p.maxPhotos;
    const code = this.planLabel();
    if (code === 'GOLD') return 5;
    if (code === 'PLUS') return 3;
    return 1;
  }

  isOverPhotoLimit(): boolean {
    const p = this.profile();
    return !!p && p.photos.length > this.maxPhotosAllowed();
  }

  allInterests(): string[] {
    const merged = [...this.catalog()];
    for (const tag of this.form.interests) {
      if (!merged.some((existing) => existing.toLowerCase() === tag.toLowerCase())) {
        merged.push(tag);
      }
    }
    return merged;
  }

  addCustomInterest(): void {
    const trimmed = this.newInterest.trim();
    if (!trimmed) {
      this.toast.warning('Please enter an interest name.');
      return;
    }

    const existing = this.allInterests().find((t) => t.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      if (!this.hasInterest(existing)) {
        this.form.interests = [...this.form.interests, existing];
      }
      this.toast.info(`"${existing}" selected.`);
    } else {
      this.catalog.update((list) => [...list, trimmed]);
      this.form.interests = [...this.form.interests, trimmed];
      this.toast.success(`Added "${trimmed}" — click Save Changes to keep it!`);
    }

    this.newInterest = '';
    this.showAddInterest.set(false);
  }

  ngOnInit(): void {
    this.loadProfile();
    this.api.get<string[]>(ApiEndpoints.profiles.interests).subscribe((r) => r.success && r.data && this.catalog.set(r.data));
  }

  loadProfile(): void {
    this.api.get<UserProfileDto>(ApiEndpoints.profiles.me).subscribe((r) => {
      if (r.success && r.data) {
        this.profile.set(r.data);
        this.syncSessionProfile(r.data);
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
          interests: [...r.data.interests],
          email: r.data.email || '',
          showEmailToOthers: !!r.data.showEmailToOthers
        };
      }
    });
  }

  private syncSessionProfile(data: UserProfileDto): void {
    const session = this.auth.session();
    if (!session) return;
    this.auth.setSession({
      ...session,
      fullName: data.fullName,
      email: data.email || '',
      avatarUrl: data.avatarUrl || ''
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
        this.syncSessionProfile(r.data);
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
      if (r.success) {
        const session = this.auth.session();
        if (session) {
          this.auth.setSession({ ...session, avatarUrl: ph.url });
        }
        this.toast.success('Main photo updated.');
        this.loadProfile();
      }
      else this.toast.error(r.message || 'Failed.');
    });
  }

  deletePhoto(ph: ProfilePhotoDto): void {
    this.api.delete(ApiEndpoints.profiles.deletePhoto(ph.encryptedPhotoId)).subscribe((r) => {
      if (r.success) {
        if (ph.isMain) {
          const session = this.auth.session();
          if (session) this.auth.setSession({ ...session, avatarUrl: '' });
        }
        this.toast.info('Photo removed.');
        this.loadProfile();
      }
      else this.toast.error(r.message || 'Failed.');
    });
  }
}
