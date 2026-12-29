import { Component, input, output, signal } from '@angular/core';
import { DiscoveryCardDto } from '../../core/models/api.models';

@Component({
  selector: 'app-profile-card',
  standalone: true,
  template: `
    <div class="card bg-base-100 shadow-xl overflow-hidden border border-base-300 max-w-md w-full mx-auto">
      <figure class="relative h-80 bg-base-300">
        <img [src]="activePhoto()" [alt]="card().fullName" class="w-full h-full object-cover" />
        @if (card().photos.length > 1) {
          <div class="absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-between px-2">
            <button type="button" class="btn btn-circle btn-xs bg-base-100/75" (click)="prevPhoto()">‹</button>
            <button type="button" class="btn btn-circle btn-xs bg-base-100/75" (click)="nextPhoto()">›</button>
          </div>
        }
        <div class="absolute top-3 left-3 flex gap-1.5">
          @if (card().isOnline) {
            <span class="badge badge-success badge-sm gap-1">● Online</span>
          }
          @if (card().isVerified) {
            <span class="badge badge-info badge-sm">✓ Verified</span>
          }
        </div>
        <div class="absolute top-3 right-3 badge badge-primary font-semibold">
          {{ card().compatibilityScore }}% Match
        </div>
      </figure>

      <div class="card-body p-5 gap-2">
        <div class="flex items-baseline justify-between">
          <h2 class="card-title text-xl">{{ card().fullName }}, {{ card().age }}</h2>
          <span class="text-xs opacity-70">{{ card().distanceKm }} km away</span>
        </div>
        <p class="text-xs opacity-75">
          {{ card().occupation || card().gender }} · {{ card().city }} · {{ card().lookingFor }}
        </p>
        <p class="text-sm line-clamp-3 mt-1">{{ card().bio || 'Ready for genuine conversations.' }}</p>

        @if (card().interests.length > 0) {
          <div class="flex flex-wrap gap-1.5 mt-2">
            @for (tag of card().interests; track tag) {
              <span class="badge badge-outline badge-sm">{{ tag }}</span>
            }
          </div>
        }

        @if (showActions()) {
          <div class="card-actions justify-center gap-3 mt-4">
            <button type="button" class="btn btn-outline btn-error flex-1" (click)="swipe.emit('Pass')">✕ Pass</button>
            <button type="button" class="btn btn-secondary btn-sm self-center" (click)="swipe.emit('SuperLike')">★ Super</button>
            <button type="button" class="btn btn-primary flex-1" (click)="swipe.emit('Like')">♥ Like</button>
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
    const photos = this.card().photos;
    if (photos.length === 0) return this.card().avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=600';
    return photos[this.photoIndex() % photos.length];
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
