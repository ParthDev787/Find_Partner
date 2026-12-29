import { Component, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { MemberActivityService } from '../../core/services/member-activity.service';

@Component({
  selector: 'app-member-preview-modal',
  standalone: true,
  template: `
    @if (activity.previewProfile(); as p) {
      <div class="modal modal-open z-50" (click)="activity.closeProfile()">
        <div class="modal-box max-w-md p-0 overflow-hidden" (click)="$event.stopPropagation()">
          <div class="relative h-72 bg-base-200 border-b-2 border-base-content">
            <img [src]="resolveAvatar(p.avatarUrl)" [alt]="p.fullName" class="w-full h-full object-cover" />
            <button type="button"
                    class="btn btn-circle btn-sm bg-base-100/85 border-2 border-base-content absolute top-3 right-3"
                    (click)="activity.closeProfile()">
              ✕
            </button>
            <div class="absolute top-3 left-3 flex gap-1.5">
              @if (p.isOnline) {
                <span class="badge bg-success text-success-content border-2 border-base-content badge-sm">● Online</span>
              }
              @if (p.isVerified) {
                <span class="badge bg-accent text-accent-content border-2 border-base-content badge-sm">✓ VIP Verified</span>
              }
            </div>
            <div class="absolute bottom-0 inset-x-0 px-5 pt-8 pb-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-white">
              <h3 class="text-xl font-extrabold">{{ p.fullName }}, {{ p.age }}</h3>
              <p class="text-xs opacity-90">&#64;{{ p.username }} · {{ p.city }} · {{ p.distanceKm }} km away</p>
            </div>
          </div>

          <div class="p-5 space-y-3">
            <div class="flex flex-wrap gap-2 text-xs font-semibold opacity-80">
              <span>{{ p.occupation || p.gender }}</span>
              <span>·</span>
              <span>Looking for: {{ p.lookingFor || 'Genuine connection' }}</span>
            </div>

            <p class="text-sm leading-relaxed">{{ p.bio || 'No bio added yet.' }}</p>

            @if (p.showEmailToOthers && p.email) {
              <div class="flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-xl bg-base-200/70 border border-base-content/15">
                <span>✉️</span>
                <span>{{ p.email }}</span>
              </div>
            }

            @if (p.interests.length > 0) {
              <div class="flex flex-wrap gap-1.5">
                @for (tag of p.interests; track tag) {
                  <span class="badge badge-outline badge-sm">{{ tag }}</span>
                }
              </div>
            }

            <div class="flex items-center gap-2 pt-2 border-t-2 border-base-content/10">
              <button type="button"
                      class="btn btn-sm flex-1"
                      [class.btn-accent]="activity.isFavourite(p.encryptedUserId)"
                      [class.btn-outline]="!activity.isFavourite(p.encryptedUserId)"
                      (click)="activity.toggleFavourite(p)">
                {{ activity.isFavourite(p.encryptedUserId) ? '★ Favourited' : '☆ Favourite' }}
              </button>
              <button type="button" class="btn btn-primary btn-sm flex-1" (click)="activity.sendLike(p, 'Like')">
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

  resolveAvatar(url?: string): string {
    if (!url) return 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=600';
    return url.startsWith('/uploads/') ? `${environment.websiteApiBaseUrl}${url}` : url;
  }
}
