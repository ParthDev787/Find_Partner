import { Component, input, output, signal } from '@angular/core';
import { DiscoveryCardDto } from '../../core/models/api.models';
import { resolveMemberAvatar } from '../../core/utils/avatar-fallback';

@Component({
  selector: 'app-profile-card',
  standalone: true,
  template: `
    <div class="card profile-glass-card rounded-3xl overflow-hidden max-w-md w-full mx-auto p-2.5 sm:p-3 gap-2.5 sm:gap-3">
      <!-- Inner Rounded Photo Frame (responsive height for mobile, tablet & laptop) -->
      <figure class="relative h-64 sm:h-80 lg:h-96 bg-base-200 rounded-2xl overflow-hidden border-2 border-base-content">
        <img [src]="activePhoto()" [alt]="card().fullName" draggable="false" class="w-full h-full object-cover pointer-events-none" />

        @if (card().photos.length > 1) {
          <div class="absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-between px-3 z-20">
            <button type="button" class="btn btn-circle btn-xs bg-base-100/85 border-2 border-base-content text-base-content" (pointerdown)="$event.stopPropagation()" (click)="prevPhoto()">‹</button>
            <button type="button" class="btn btn-circle btn-xs bg-base-100/85 border-2 border-base-content text-base-content" (pointerdown)="$event.stopPropagation()" (click)="nextPhoto()">›</button>
          </div>
        }

        <!-- Top-left status badges -->
        <div class="absolute top-3 left-3 flex items-center gap-1.5 z-20">
          @if (card().isOnline) {
            <span class="badge bg-success/95 text-success-content border-2 border-base-content badge-sm gap-1">
              <span class="w-1.5 h-1.5 rounded-full bg-current"></span>
              Online
            </span>
          }
          @if (card().isVerified) {
            <span class="badge bg-info/95 text-info-content border-2 border-base-content badge-sm">✓ Verified</span>
          }
        </div>

        <!-- Top-right match score + quick like -->
        <div class="absolute top-3 right-3 flex items-center gap-2 z-20">
          <span class="badge bg-accent text-accent-content border-2 border-base-content font-extrabold shadow-[2px_2px_0_var(--color-base-content)]">
            {{ card().compatibilityScore }}% Match
          </span>
          @if (showActions()) {
            <button type="button" (pointerdown)="$event.stopPropagation()" (click)="swipe.emit('Like')" aria-label="Quick Like"
                    class="btn btn-square btn-sm bg-primary text-primary-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] rounded-xl">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="size-4">
                <path d="m11.645 20.91-.007-.003-.022-.012a15.247 15.247 0 0 1-.383-.218 25.18 25.18 0 0 1-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0 1 12 5.052 5.5 5.5 0 0 1 16.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 0 1-4.244 3.17 15.247 15.247 0 0 1-.383.219l-.022.012-.007.004-.003.001a.752.752 0 0 1-.704 0l-.003-.001Z" />
              </svg>
            </button>
          }
        </div>
      </figure>

      <!-- Info Area sitting cleanly on the pastel-mint glass card -->
      <div class="px-1.5 sm:px-2 pb-1 space-y-1.5 sm:space-y-2 text-base-content">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <h2 class="text-lg sm:text-xl font-extrabold tracking-tight leading-tight truncate">{{ card().fullName }}, {{ card().age }}</h2>
              <span class="badge badge-outline badge-xs font-bold">{{ card().gender }}</span>
            </div>
            <p class="text-xs font-semibold opacity-80 mt-0.5 truncate">
              📍 {{ card().city }}{{ card().country ? ', ' + card().country : '' }}{{ card().occupation ? ' · ' + card().occupation : '' }}
            </p>
            @if (card().lookingFor) {
              <p class="text-[11px] opacity-65 truncate">Looking for: {{ card().lookingFor }}</p>
            }
          </div>
          <span class="badge bg-base-100/80 border border-base-content text-[11px] font-bold shrink-0">
            {{ card().distanceKm }} km
          </span>
        </div>

        <p class="text-sm leading-snug line-clamp-2 opacity-90">{{ card().bio || 'Ready for genuine conversations.' }}</p>

        @if (card().interests.length > 0) {
          <div class="flex flex-wrap gap-1.5 pt-0.5">
            @for (tag of card().interests; track tag) {
              <span class="badge bg-base-100/75 text-base-content border border-base-content/70 badge-sm font-semibold">{{ tag }}</span>
            }
          </div>
        }

        @if (showActions()) {
          <div class="flex items-center justify-center gap-3 pt-2 mt-1 border-t-2 border-base-content/15">
            <button type="button" class="btn bg-base-100 text-base-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] flex-1 rounded-xl" (click)="swipe.emit('Pass')">✕ Pass</button>
            <button type="button" class="btn btn-accent btn-sm self-center rounded-xl" (click)="swipe.emit('SuperLike')">★ Super</button>
            <button type="button" class="btn btn-primary flex-1 rounded-xl" (click)="swipe.emit('Like')">♥ Like</button>
          </div>
        }
      </div>
    </div>
  `
})
export class ProfileCardComponent {
  readonly card = input.required<DiscoveryCardDto>();
  readonly showActions = input(true);
  readonly swipe = output<'Like' | 'SuperLike' | 'Pass'>();

  private readonly photoIndex = signal(0);

  activePhoto(): string {
    const c = this.card();
    const photos = c.photos;
    if (photos.length === 0) return resolveMemberAvatar(c.avatarUrl, c.fullName, c.encryptedUserId);
    return resolveMemberAvatar(photos[this.photoIndex() % photos.length], c.fullName, c.encryptedUserId);
  }

  prevPhoto(): void {
    const n = this.card().photos.length;
    if (n > 1) this.photoIndex.update((i) => (i - 1 + n) % n);
  }

  nextPhoto(): void {
    const n = this.card().photos.length;
    if (n > 1) this.photoIndex.update((i) => (i + 1) % n);
  }
}
