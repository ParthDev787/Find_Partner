import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { resolveMemberAvatar } from '../../core/utils/avatar-fallback';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PagedResult } from '../../core/api-client/api-result.model';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { UserProfileDto } from '../../core/models/api.models';
import { MemberActivityService } from '../../core/services/member-activity.service';

@Component({
  selector: 'app-search-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="max-w-6xl mx-auto w-full flex flex-col gap-4 md:h-full md:min-h-0">
      <div class="flex flex-wrap items-end justify-between gap-3 shrink-0">
        <div>
          <h1 class="text-2xl font-extrabold tracking-tight">Search Members</h1>
          <p class="text-sm opacity-70">Find people by name, city, age, gender, or shared interests</p>
        </div>
        <span class="badge bg-accent text-accent-content border-2 border-base-content font-bold px-3 py-3">
          {{ filteredMembers().length }} member(s)
        </span>
      </div>

      <!-- Filter Bar -->
      <div class="card p-4 shrink-0">
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div class="lg:col-span-2">
            <label class="label py-0.5"><span class="label-text text-xs font-bold">Keyword</span></label>
            <input class="input input-sm w-full" [(ngModel)]="queryText"
                   placeholder="Search name, city, bio, interest..." />
          </div>
          <div>
            <label class="label py-0.5"><span class="label-text text-xs font-bold">Min Age</span></label>
            <input type="number" min="18" max="99" class="input input-sm w-full" [(ngModel)]="minAge" />
          </div>
          <div>
            <label class="label py-0.5"><span class="label-text text-xs font-bold">Max Age</span></label>
            <input type="number" min="18" max="99" class="input input-sm w-full" [(ngModel)]="maxAge" />
          </div>
          <div>
            <label class="label py-0.5"><span class="label-text text-xs font-bold">Gender</span></label>
            <select class="select select-sm w-full" [(ngModel)]="gender">
              <option value="Everyone">Everyone</option>
              <option value="Female">Female</option>
              <option value="Male">Male</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div class="flex gap-2">
            <button type="button" class="btn btn-primary btn-sm flex-1" (click)="search()">
              Search
            </button>
            <button type="button" class="btn btn-outline btn-sm" (click)="clearFilters()">
              Clear
            </button>
          </div>
        </div>
      </div>

      @if (loading()) {
        <div class="flex justify-center py-16">
          <span class="loading loading-spinner loading-lg text-primary"></span>
        </div>
      } @else {
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 content-start md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 pb-1 sleek-scroll">
          @for (m of filteredMembers(); track m.encryptedUserId) {
            <div class="card p-3 gap-3 hover:-translate-y-1 transition-transform">
              <div class="relative h-56 rounded-2xl overflow-hidden border-2 border-base-content cursor-pointer"
                   (click)="activity.openProfile(m)">
                <img [src]="resolveAvatar(m)" [alt]="m.fullName" class="w-full h-full object-cover" />
                <div class="absolute top-2.5 left-2.5 flex gap-1.5">
                  @if (m.isOnline) {
                    <span class="badge bg-success text-success-content border border-base-content badge-xs">● Live</span>
                  }
                  @if (m.isVerified) {
                    <span class="badge bg-accent text-accent-content border border-base-content badge-xs">VIP</span>
                  }
                </div>
                <button type="button"
                        (click)="$event.stopPropagation(); activity.toggleFavourite(m)"
                        [title]="activity.isFavourite(m.encryptedUserId) ? 'Remove Favourite' : 'Save Favourite'"
                        class="btn btn-square btn-xs absolute top-2.5 right-2.5 border-2 border-base-content rounded-lg"
                        [class.bg-accent]="activity.isFavourite(m.encryptedUserId)"
                        [class.text-accent-content]="activity.isFavourite(m.encryptedUserId)"
                        [class.bg-base-100]="!activity.isFavourite(m.encryptedUserId)">
                  {{ activity.isFavourite(m.encryptedUserId) ? '★' : '☆' }}
                </button>
              </div>

              <div class="px-1 space-y-2">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0 cursor-pointer" (click)="activity.openProfile(m)">
                    <h3 class="font-extrabold text-base truncate">{{ m.fullName }}, {{ m.age }}</h3>
                    <p class="text-xs opacity-75 font-semibold truncate">📍 {{ m.city }} · {{ m.distanceKm }} km</p>
                  </div>
                  <button type="button" class="btn btn-primary btn-xs rounded-lg shrink-0"
                          (click)="activity.sendLike(m, 'Like')">
                    ♥ Like
                  </button>
                </div>

                @if (m.interests.length > 0) {
                  <div class="flex flex-wrap gap-1">
                    @for (tag of m.interests.slice(0, 4); track tag) {
                      <span class="badge badge-outline badge-xs">{{ tag }}</span>
                    }
                  </div>
                }

                <button type="button" class="btn btn-outline btn-xs w-full rounded-lg"
                        (click)="activity.openProfile(m)">
                  View Profile
                </button>
              </div>
            </div>
          } @empty {
            <div class="card p-10 text-center col-span-full space-y-2">
              <h3 class="font-bold text-lg">No members match your search</h3>
              <p class="text-sm opacity-70">Try clearing your keyword or expanding the age range.</p>
            </div>
          }
        </div>
      }
    </div>
  `
})
export class SearchPageComponent implements OnInit {
  private readonly api = inject(PortalApiService);
  readonly activity = inject(MemberActivityService);

  readonly members = signal<UserProfileDto[]>([]);
  readonly loading = signal(false);

  queryText = '';
  minAge = 18;
  maxAge = 60;
  gender = 'Everyone';

  readonly filteredMembers = computed(() => {
    const q = this.queryText.trim().toLowerCase();
    if (!q) return this.members();
    return this.members().filter((m) =>
      m.fullName.toLowerCase().includes(q) ||
      m.city.toLowerCase().includes(q) ||
      m.bio.toLowerCase().includes(q) ||
      m.interests.some((i) => i.toLowerCase().includes(q))
    );
  });

  ngOnInit(): void {
    this.activity.ensureLoaded();
    this.search();
  }

  search(): void {
    this.loading.set(true);
    this.api.get<PagedResult<UserProfileDto>>(ApiEndpoints.profiles.search, {
      minAge: this.minAge,
      maxAge: this.maxAge,
      preferredGender: this.gender,
      orderBy: 'lastActive',
      page: 1,
      pageSize: 40
    }).subscribe((res) => {
      this.loading.set(false);
      if (res.success && res.data?.items) {
        this.members.set(res.data.items);
      }
    });
  }

  clearFilters(): void {
    this.queryText = '';
    this.minAge = 18;
    this.maxAge = 60;
    this.gender = 'Everyone';
    this.search();
  }

  resolveAvatar(member: UserProfileDto): string {
    return resolveMemberAvatar(member.avatarUrl, member.fullName, member.encryptedUserId);
  }
}
