import { Component, effect, inject, signal } from '@angular/core';
import { resolveMemberAvatar } from '../../core/utils/avatar-fallback';
import { UserProfileDto } from '../../core/models/api.models';
import { MemberActivityService } from '../../core/services/member-activity.service';

@Component({
  selector: 'app-member-preview-modal',
  standalone: true,
  template: `
    @if (activity.previewProfile(); as p) {
      <div class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/45 backdrop-blur-[3px]"
           (click)="activity.closeProfile()">
        <div class="card profile-glass-card rounded-3xl overflow-hidden max-w-md w-full max-h-[92vh] p-2.5 sm:p-3 gap-2.5 sm:gap-3 flex flex-col"
             (click)="$event.stopPropagation()">
          <!-- Inner Rounded Photo Frame (matching Pop-Glass Discover card) -->
          <figure class="relative h-64 sm:h-72 bg-base-200 rounded-2xl overflow-hidden border-2 border-base-content shrink-0">
            <img [src]="activePhoto(p)" [alt]="p.fullName" class="w-full h-full object-cover" />

            @if (photoUrls(p).length > 1) {
              <div class="absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-between px-3 z-20">
                <button type="button"
                        class="btn btn-circle btn-xs bg-base-100/90 border-2 border-base-content text-base-content"
                        (click)="prevPhoto(p)">‹</button>
                <button type="button"
                        class="btn btn-circle btn-xs bg-base-100/90 border-2 border-base-content text-base-content"
                        (click)="nextPhoto(p)">›</button>
              </div>
              <span class="badge badge-xs bg-black/70 text-white border-0 absolute left-3 bottom-3 z-20 font-bold">
                {{ (photoIndex() % photoUrls(p).length) + 1 }} / {{ photoUrls(p).length }}
              </span>
            }

            <!-- Top-left status badges -->
            <div class="absolute top-3 left-3 flex items-center gap-1.5 z-20">
              @if (p.isOnline) {
                <span class="badge bg-success/95 text-success-content border-2 border-base-content badge-sm gap-1 font-bold">
                  <span class="w-1.5 h-1.5 rounded-full bg-current"></span>
                  Online
                </span>
              }
              @if (p.isVerified) {
                <span class="badge bg-info/95 text-info-content border-2 border-base-content badge-sm font-bold">✓ Verified</span>
              }
            </div>

            <!-- Top-right close button -->
            <button type="button"
                    aria-label="Close profile preview"
                    class="btn btn-circle btn-xs bg-base-100/90 text-base-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] absolute top-3 right-3 z-20"
                    (click)="activity.closeProfile()">
              ✕
            </button>
          </figure>

          <!-- Clean Details Section (matches Discover Pop-Glass card) -->
          <div class="px-1.5 sm:px-2 pb-1 space-y-2 text-base-content overflow-y-auto sleek-scroll">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <h2 class="text-lg sm:text-xl font-extrabold tracking-tight leading-tight">{{ p.fullName }}, {{ p.age }}</h2>
                  @if (p.gender) {
                    <span class="badge badge-outline badge-xs font-bold">{{ p.gender }}</span>
                  }
                </div>
                <p class="text-xs font-semibold opacity-80 mt-0.5">
                  📍 {{ p.city }}{{ p.country ? ', ' + p.country : '' }}{{ p.occupation ? ' · ' + p.occupation : '' }}
                </p>
                @if (p.lookingFor) {
                  <p class="text-[11px] opacity-65">Looking for: {{ p.lookingFor }}</p>
                }
              </div>
              <span class="badge bg-base-100/85 border border-base-content text-[11px] font-bold shrink-0">
                {{ p.distanceKm }} km
              </span>
            </div>

            <p class="text-sm leading-snug opacity-90">{{ p.bio || 'Ready for genuine conversations.' }}</p>

            @if (p.showEmailToOthers && p.email) {
              <div class="flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-xl bg-base-100/70 border border-base-content/25">
                <span>✉️</span>
                <span class="break-all">{{ p.email }}</span>
              </div>
            }

            @if (p.interests.length > 0) {
              <div class="flex flex-wrap gap-1.5 pt-0.5">
                @for (tag of p.interests; track tag) {
                  <span class="badge bg-base-100/75 text-base-content border border-base-content/70 badge-sm font-semibold">{{ tag }}</span>
                }
              </div>
            }

            <div class="flex items-center justify-center gap-2.5 pt-2.5 mt-1 border-t-2 border-base-content/15">
              <button type="button"
                      class="btn btn-sm flex-1 rounded-xl border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)]"
                      [class.bg-accent]="activity.isFavourite(p.encryptedUserId)"
                      [class.text-accent-content]="activity.isFavourite(p.encryptedUserId)"
                      [class.bg-base-100]="!activity.isFavourite(p.encryptedUserId)"
                      [class.text-base-content]="!activity.isFavourite(p.encryptedUserId)"
                      (click)="activity.toggleFavourite(p)">
                {{ activity.isFavourite(p.encryptedUserId) ? '★ Saved' : '☆ Save' }}
              </button>
              <button type="button"
                      class="btn btn-accent btn-sm rounded-xl border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)]"
                      (click)="activity.sendLike(p, 'SuperLike')">
                ★ Super
              </button>
              <button type="button"
                      class="btn btn-primary btn-sm flex-1 rounded-xl border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)]"
                      (click)="activity.sendLike(p, 'Like')">
                ♥ Like
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `
})
export class MemberPreviewModalComponent {
  readonly activity = inject(MemberActivityService);
  readonly photoIndex = signal(0);

  constructor() {
    effect(() => {
      this.activity.previewProfile();
      this.photoIndex.set(0);
    });
  }

  photoUrls(member: UserProfileDto): string[] {
    const urls = (member.photos ?? []).map((ph) => ph.url).filter(Boolean);
    if (member.avatarUrl && !urls.includes(member.avatarUrl)) {
      return [member.avatarUrl, ...urls];
    }
    return urls.length > 0 ? urls : (member.avatarUrl ? [member.avatarUrl] : []);
  }

  activePhoto(member: UserProfileDto): string {
    const urls = this.photoUrls(member);
    if (urls.length === 0) return resolveMemberAvatar(null, member.fullName, member.encryptedUserId);
    return resolveMemberAvatar(urls[this.photoIndex() % urls.length], member.fullName, member.encryptedUserId);
  }

  prevPhoto(member: UserProfileDto): void {
    const n = this.photoUrls(member).length;
    if (n > 1) this.photoIndex.update((i) => (i - 1 + n) % n);
  }

  nextPhoto(member: UserProfileDto): void {
    const n = this.photoUrls(member).length;
    if (n > 1) this.photoIndex.update((i) => (i + 1) % n);
  }
}
