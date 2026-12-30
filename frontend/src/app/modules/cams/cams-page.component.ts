import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { resolveMemberAvatar } from '../../core/utils/avatar-fallback';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PagedResult } from '../../core/api-client/api-result.model';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { UserProfileDto } from '../../core/models/api.models';
import { MemberActivityService } from '../../core/services/member-activity.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-cams-page',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="max-w-6xl mx-auto w-full flex flex-col gap-4 md:h-full md:min-h-0">
      <div class="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <div class="flex items-center gap-2">
            <h1 class="text-2xl font-extrabold tracking-tight">Live Cams &amp; Video Lounge</h1>
            <span class="badge bg-accent text-accent-content border-2 border-base-content badge-sm font-bold">Beta</span>
          </div>
          <p class="text-sm opacity-70">See verified members available for future WebRTC video dates</p>
        </div>
        <a routerLink="/chat" class="btn btn-primary btn-sm">Open Encrypted Chat</a>
      </div>

      @if (loading()) {
        <div class="flex justify-center py-16">
          <span class="loading loading-spinner loading-lg text-primary"></span>
        </div>
      } @else {
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 content-start md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 pb-1 sleek-scroll">
          @for (m of members(); track m.encryptedUserId) {
            <div class="card p-3 gap-3">
              <div class="relative h-60 rounded-2xl overflow-hidden border-2 border-base-content cursor-pointer"
                   (click)="activity.openProfile(m)">
                <img [src]="resolveAvatar(m)" [alt]="m.fullName" class="w-full h-full object-cover" />
                <div class="absolute top-2.5 left-2.5">
                  @if (m.isOnline) {
                    <span class="badge bg-error text-error-content border-2 border-base-content badge-sm gap-1">
                      <span class="w-1.5 h-1.5 rounded-full bg-current animate-pulse"></span>
                      Online Now
                    </span>
                  } @else {
                    <span class="badge bg-base-100/85 border border-base-content badge-xs font-semibold">Offline</span>
                  }
                </div>
                <div class="absolute bottom-0 inset-x-0 px-3 pt-8 pb-2.5 bg-gradient-to-t from-black/85 to-transparent text-white">
                  <div class="font-extrabold text-sm">{{ m.fullName }}, {{ m.age }}</div>
                  <div class="text-[11px] opacity-85">{{ m.city }}</div>
                </div>
              </div>

              <div class="flex gap-2 px-1">
                <button type="button" class="btn btn-outline btn-xs flex-1 rounded-lg" (click)="activity.openProfile(m)">
                  Profile
                </button>
                <button type="button" class="btn btn-primary btn-xs flex-1 rounded-lg" (click)="requestVideoInvite(m)">
                  📹 Video Invite
                </button>
              </div>
            </div>
          } @empty {
            <div class="card p-10 text-center col-span-full">
              <p class="opacity-70">No members available right now.</p>
            </div>
          }
        </div>
      }
    </div>
  `
})
export class CamsPageComponent implements OnInit {
  private readonly api = inject(PortalApiService);
  private readonly toast = inject(ToastService);
  readonly activity = inject(MemberActivityService);

  readonly members = signal<UserProfileDto[]>([]);
  readonly loading = signal(false);

  ngOnInit(): void {
    this.activity.ensureLoaded();
    this.loading.set(true);
    this.api.get<PagedResult<UserProfileDto>>(ApiEndpoints.profiles.search, {
      minAge: 18,
      maxAge: 60,
      preferredGender: 'Everyone',
      orderBy: 'lastActive',
      page: 1,
      pageSize: 12
    }).subscribe((res) => {
      this.loading.set(false);
      if (res.success && res.data?.items) {
        const sorted = [...res.data.items].sort((a, b) => Number(b.isOnline) - Number(a.isOnline));
        this.members.set(sorted);
      }
    });
  }

  requestVideoInvite(m: UserProfileDto): void {
    this.toast.info(`WebRTC video rooms are coming soon — message ${m.fullName} in Encrypted Chat meanwhile!`);
  }

  resolveAvatar(member: UserProfileDto): string {
    return resolveMemberAvatar(member.avatarUrl, member.fullName, member.encryptedUserId);
  }
}
