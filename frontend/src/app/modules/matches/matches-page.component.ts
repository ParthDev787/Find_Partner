import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { DiscoveryCardDto, MatchItemDto, MatchNotificationDto, MatchRequestItemDto, SwipeResultDto } from '../../core/models/api.models';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { ToastService } from '../../core/services/toast.service';
import { ProfileCardComponent } from '../../shared-ui/components/profile-card.component';
import { resolveMemberAvatar } from '../../core/utils/avatar-fallback';

@Component({
  selector: 'app-matches-page',
  standalone: true,
  imports: [RouterLink, ProfileCardComponent],
  template: `
    <div class="max-w-5xl mx-auto w-full flex flex-col gap-4 md:h-full md:min-h-0">
      <div class="flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <h1 class="text-xl sm:text-2xl font-extrabold tracking-tight">Matches, Requests &amp; Likes</h1>
        <div role="tablist" class="tabs tabs-boxed w-full sm:w-auto">
          <button type="button" role="tab" class="tab" [class.tab-active]="tab() === 'matches'" (click)="switchTab('matches')">
            Matches ({{ matches().length }})
          </button>
          <button type="button" role="tab" class="tab" [class.tab-active]="tab() === 'requests'" (click)="switchTab('requests')">
            Requests ({{ requests().length }})
          </button>
          <button type="button" role="tab" class="tab" [class.tab-active]="tab() === 'likes'" (click)="switchTab('likes')">
            Likes
          </button>
          <button type="button" role="tab" class="tab" [class.tab-active]="tab() === 'alerts'" (click)="switchTab('alerts')">
            Alerts ({{ unreadNotifs() }})
          </button>
        </div>
      </div>

      @if (tab() === 'matches') {
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 content-start md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 pb-1 sleek-scroll">
          @for (m of matches(); track m.encryptedMatchId) {
            <div class="card bg-base-100 border border-base-300 shadow">
              <div class="card-body p-4 gap-3">
                <div class="flex items-center gap-3">
                  <div class="avatar" [class.online]="m.isOnline">
                    <div class="w-14 rounded-full">
                      <img [src]="resolveAvatar(m.partnerAvatarUrl, m.partnerName, m.encryptedMatchId)" [alt]="m.partnerName" />
                    </div>
                  </div>
                  <div>
                    <h3 class="font-bold">{{ m.partnerName }}, {{ m.partnerAge }}</h3>
                    <p class="text-xs opacity-70">📍 {{ m.partnerCity }}</p>
                    @if (m.isSuperLike) {
                      <span class="badge badge-secondary badge-xs mt-1">★ Super Like</span>
                    }
                  </div>
                </div>
                <div class="card-actions justify-between">
                  <button type="button" class="btn btn-ghost btn-xs text-error" (click)="unmatch(m)">Unmatch</button>
                  <a routerLink="/chat" class="btn btn-primary btn-xs">Open Chat</a>
                </div>
              </div>
            </div>
          } @empty {
            <p class="opacity-70 col-span-full">No matches yet — swipe in Discover to connect!</p>
          }
        </div>
      }

      @if (tab() === 'requests') {
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 content-start md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 pb-1 sleek-scroll">
          @for (r of requests(); track r.encryptedRequestId) {
            <div class="card bg-base-100 border border-base-300 shadow p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0">
                <div class="avatar shrink-0"><div class="w-12 rounded-full"><img [src]="resolveAvatar(r.senderAvatarUrl, r.senderName, r.encryptedRequestId)" /></div></div>
                <div class="min-w-0">
                  <div class="font-bold truncate">{{ r.senderName }}, {{ r.senderAge }}</div>
                  <div class="text-xs opacity-70 truncate">📍 {{ r.senderCity }}</div>
                  @if (r.isSuperLike) { <span class="badge badge-secondary badge-xs mt-0.5">★ Super Like</span> }
                </div>
              </div>
              <div class="flex gap-2 shrink-0 self-end sm:self-center">
                <button type="button" class="btn btn-outline btn-error btn-xs" (click)="respond(r, false)">Reject</button>
                <button type="button" class="btn btn-success btn-xs" (click)="respond(r, true)">Accept</button>
              </div>
            </div>
          } @empty {
            <p class="opacity-70">No pending match requests.</p>
          }
        </div>
      }

      @if (tab() === 'likes') {
        <div class="flex flex-col gap-4 md:flex-1 md:min-h-0">
          <div class="flex flex-wrap gap-2 shrink-0">
            <button type="button" class="btn btn-sm" [class.btn-primary]="likePredicate() === 'i-like'" (click)="loadLikes('i-like')">Members I Like</button>
            <button type="button" class="btn btn-sm" [class.btn-primary]="likePredicate() === 'liked-me'" (click)="loadLikes('liked-me')">Who Liked Me (Gold)</button>
            <button type="button" class="btn btn-sm" [class.btn-primary]="likePredicate() === 'mutual'" (click)="loadLikes('mutual')">Mutual</button>
          </div>
          @if (likesMessage()) {
            <div class="alert alert-warning text-sm shrink-0">{{ likesMessage() }}</div>
          }
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 content-start md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 pb-1 sleek-scroll">
            @for (c of likesList(); track c.encryptedUserId) {
              <app-profile-card [card]="c" [showActions]="false" />
            }
          </div>
        </div>
      }

      @if (tab() === 'alerts') {
        <div class="flex flex-col gap-3 md:flex-1 md:min-h-0">
          <div class="flex justify-end gap-2 shrink-0">
            <button type="button" class="btn btn-xs btn-outline" (click)="markAllRead()">Mark All Read</button>
            <button type="button" class="btn btn-xs btn-ghost text-error" (click)="clearNotifs()">Clear All</button>
          </div>
          <div class="space-y-2.5 md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 pb-1 sleek-scroll">
          @for (n of notifications(); track n.encryptedNotificationId) {
            <div class="alert shadow-sm" [class.alert-info]="!n.isRead">
              <div class="flex-1">
                <div class="font-bold text-sm">{{ n.title }}</div>
                <div class="text-xs opacity-80">{{ n.message }}</div>
              </div>
              @if (!n.isRead) {
                <button type="button" class="btn btn-xs" (click)="markRead(n)">Mark Read</button>
              }
            </div>
          } @empty {
            <p class="opacity-70">No notifications.</p>
          }
          </div>
        </div>
      }
    </div>
  `
})
export class MatchesPageComponent implements OnInit {
  readonly resolveAvatar = resolveMemberAvatar;

  private readonly api = inject(PortalApiService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmDialogService);

  readonly tab = signal<'matches' | 'requests' | 'likes' | 'alerts'>('matches');
  readonly matches = signal<MatchItemDto[]>([]);
  readonly requests = signal<MatchRequestItemDto[]>([]);
  readonly likesList = signal<DiscoveryCardDto[]>([]);
  readonly likePredicate = signal<'i-like' | 'liked-me' | 'mutual'>('i-like');
  readonly likesMessage = signal('');
  readonly notifications = signal<MatchNotificationDto[]>([]);

  ngOnInit(): void {
    this.loadAll();
  }

  unreadNotifs(): number {
    return this.notifications().filter((n) => !n.isRead).length;
  }

  switchTab(t: 'matches' | 'requests' | 'likes' | 'alerts'): void {
    this.tab.set(t);
    if (t === 'likes') this.loadLikes(this.likePredicate());
  }

  loadAll(): void {
    this.api.get<MatchItemDto[]>(ApiEndpoints.matches.base).subscribe((r) => r.success && r.data && this.matches.set(r.data));
    this.api.get<MatchRequestItemDto[]>(ApiEndpoints.matches.requests).subscribe((r) => r.success && r.data && this.requests.set(r.data));
    this.api.get<MatchNotificationDto[]>(ApiEndpoints.matches.notifications).subscribe((r) => r.success && r.data && this.notifications.set(r.data));
  }

  loadLikes(pred: 'i-like' | 'liked-me' | 'mutual'): void {
    this.likePredicate.set(pred);
    this.likesMessage.set('');
    this.api.get<DiscoveryCardDto[]>(ApiEndpoints.matches.likes, { predicate: pred }).subscribe((r) => {
      if (r.success && r.data) {
        this.likesList.set(r.data);
      } else {
        this.likesList.set([]);
        this.likesMessage.set(r.message || 'Unavailable.');
      }
    });
  }

  respond(req: MatchRequestItemDto, accept: boolean): void {
    const endpoint = accept ? ApiEndpoints.matches.accept(req.encryptedRequestId) : ApiEndpoints.matches.reject(req.encryptedRequestId);
    this.api.post<SwipeResultDto>(endpoint).subscribe((r) => {
      if (r.success) {
        this.toast.success(r.data?.message || 'Updated.');
        this.loadAll();
      } else {
        this.toast.error(r.message || 'Action failed.');
      }
    });
  }

  async unmatch(m: MatchItemDto): Promise<void> {
    const ok = await this.confirm.confirm('Unmatch', `Remove ${m.partnerName} from your matches?`, 'Unmatch');
    if (!ok) return;
    this.api.delete<boolean>(ApiEndpoints.matches.unmatch(m.encryptedMatchId)).subscribe((r) => {
      if (r.success) {
        this.toast.info('Unmatched.');
        this.loadAll();
      }
    });
  }

  markRead(n: MatchNotificationDto): void {
    this.api.post(ApiEndpoints.matches.readNotification(n.encryptedNotificationId)).subscribe(() => this.loadAll());
  }

  markAllRead(): void {
    this.api.post(ApiEndpoints.matches.readAllNotifications).subscribe(() => this.loadAll());
  }

  clearNotifs(): void {
    this.api.delete(ApiEndpoints.matches.clearNotifications).subscribe(() => this.loadAll());
  }
}
