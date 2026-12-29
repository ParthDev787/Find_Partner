import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { MemberActivityService } from '../../core/services/member-activity.service';

@Component({
  selector: 'app-favourites-page',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="max-w-5xl mx-auto space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-extrabold tracking-tight">Favourite Profiles</h1>
          <p class="text-sm opacity-70">Your bookmarked people to revisit and connect with anytime</p>
        </div>
        <span class="badge bg-accent text-accent-content border-2 border-base-content font-bold px-3 py-3">
          ★ {{ activity.favourites().length }} saved
        </span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        @for (p of activity.favourites(); track p.encryptedUserId) {
          <div class="card p-3 gap-3 hover:-translate-y-1 transition-transform">
            <div class="relative h-52 rounded-2xl overflow-hidden border-2 border-base-content cursor-pointer"
                 (click)="activity.openProfile(p)">
              <img [src]="resolveAvatar(p.avatarUrl)" [alt]="p.fullName" class="w-full h-full object-cover" />
              <button type="button"
                      class="btn btn-square btn-xs bg-accent text-accent-content border-2 border-base-content absolute top-2.5 right-2.5 rounded-lg"
                      title="Remove from Favourites"
                      (click)="$event.stopPropagation(); activity.toggleFavourite(p)">
                ★
              </button>
              @if (p.isOnline) {
                <span class="badge bg-success text-success-content border border-base-content badge-xs absolute top-2.5 left-2.5">
                  ● Live
                </span>
              }
            </div>

            <div class="px-1 space-y-2">
              <div class="cursor-pointer" (click)="activity.openProfile(p)">
                <h3 class="font-extrabold text-base truncate">{{ p.fullName }}, {{ p.age }}</h3>
                <p class="text-xs opacity-75 font-semibold truncate">📍 {{ p.city }} · {{ p.occupation || p.gender }}</p>
              </div>
              <div class="flex gap-2">
                <button type="button" class="btn btn-outline btn-xs flex-1 rounded-lg" (click)="activity.openProfile(p)">
                  View
                </button>
                <button type="button" class="btn btn-primary btn-xs flex-1 rounded-lg" (click)="activity.sendLike(p, 'Like')">
                  ♥ Like
                </button>
              </div>
            </div>
          </div>
        } @empty {
          <div class="card p-10 text-center col-span-full space-y-3">
            <h3 class="font-extrabold text-lg">No favourites saved yet</h3>
            <p class="text-sm opacity-70">Tap the ★ button on any member in Search, Visits, or VIP Members to save them here.</p>
            <div>
              <a routerLink="/search" class="btn btn-primary btn-sm">Browse Members</a>
            </div>
          </div>
        }
      </div>
    </div>
  `
})
export class FavouritesPageComponent implements OnInit {
  readonly activity = inject(MemberActivityService);

  ngOnInit(): void {
    this.activity.ensureLoaded();
  }

  resolveAvatar(url?: string): string {
    if (!url) return 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=500';
    return url.startsWith('/uploads/') ? `${environment.websiteApiBaseUrl}${url}` : url;
  }
}
