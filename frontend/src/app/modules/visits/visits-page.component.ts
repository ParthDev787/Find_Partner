import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { resolveMemberAvatar } from '../../core/utils/avatar-fallback';
import { UserProfileDto } from '../../core/models/api.models';
import { MemberActivityService } from '../../core/services/member-activity.service';

@Component({
  selector: 'app-visits-page',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="max-w-5xl mx-auto w-full flex flex-col gap-4 md:h-full md:min-h-0">
      <div class="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 class="text-2xl font-extrabold tracking-tight">Profile Visits</h1>
          <p class="text-sm opacity-70">Members you recently opened and explored</p>
        </div>
        @if (activity.visits().length > 0) {
          <button type="button" class="btn btn-outline btn-sm" (click)="activity.clearVisits()">
            Clear History
          </button>
        }
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 content-start md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 pb-1 sleek-scroll">
        @for (entry of activity.visits(); track entry.profile.encryptedUserId) {
          <div class="card p-4 gap-3 hover:-translate-y-0.5 transition-transform">
            <div class="flex items-center gap-3">
              <img [src]="resolveAvatar(entry.profile)"
                   [alt]="entry.profile.fullName"
                   (click)="activity.openProfile(entry.profile)"
                   class="w-14 h-14 rounded-2xl object-cover border-2 border-base-content cursor-pointer shrink-0" />
              <div class="min-w-0 flex-1">
                <h3 class="font-extrabold text-sm truncate cursor-pointer" (click)="activity.openProfile(entry.profile)">
                  {{ entry.profile.fullName }}, {{ entry.profile.age }}
                </h3>
                <p class="text-xs opacity-70 truncate">📍 {{ entry.profile.city }}</p>
                <p class="text-[11px] font-semibold opacity-60 mt-0.5">{{ formatTime(entry.visitedAtIso) }}</p>
              </div>
            </div>

            <div class="flex items-center gap-2 pt-2 border-t border-base-content/10">
              <button type="button" class="btn btn-xs flex-1 rounded-lg"
                      [class.btn-accent]="activity.isFavourite(entry.profile.encryptedUserId)"
                      [class.btn-outline]="!activity.isFavourite(entry.profile.encryptedUserId)"
                      (click)="activity.toggleFavourite(entry.profile)">
                {{ activity.isFavourite(entry.profile.encryptedUserId) ? '★ Saved' : '☆ Favourite' }}
              </button>
              <button type="button" class="btn btn-primary btn-xs flex-1 rounded-lg"
                      (click)="activity.sendLike(entry.profile, 'Like')">
                ♥ Like
              </button>
            </div>
          </div>
        } @empty {
          <div class="card p-10 text-center col-span-full space-y-3">
            <h3 class="font-extrabold text-lg">No profile visits yet</h3>
            <p class="text-sm opacity-70">Click any VIP member in the sidebar or explore members in Search to track visits.</p>
            <div>
              <a routerLink="/search" class="btn btn-primary btn-sm">Explore Search</a>
            </div>
          </div>
        }
      </div>
    </div>
  `
})
export class VisitsPageComponent implements OnInit {
  readonly activity = inject(MemberActivityService);

  ngOnInit(): void {
    this.activity.ensureLoaded();
  }

  resolveAvatar(member: UserProfileDto): string {
    return resolveMemberAvatar(member.avatarUrl, member.fullName, member.encryptedUserId);
  }

  formatTime(iso: string): string {
    const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
    if (mins < 1) return 'Visited just now';
    if (mins < 60) return `Visited ${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `Visited ${hours}h ago`;
    return `Visited ${new Date(iso).toLocaleDateString()}`;
  }
}
