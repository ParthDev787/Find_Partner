import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiEndpoints } from '../api-client/api-endpoints';
import { PagedResult } from '../api-client/api-result.model';
import { PortalApiService } from '../api-client/portal-api.service';
import { AuthStore } from '../auth/auth.store';
import { ConversationSummaryDto, UserProfileDto } from '../models/api.models';
import { ToastService } from './toast.service';

export interface VisitedMemberEntry {
  profile: UserProfileDto;
  visitedAtIso: string;
}

@Injectable({ providedIn: 'root' })
export class MemberActivityService {
  private readonly api = inject(PortalApiService);
  private readonly auth = inject(AuthStore);
  private readonly toast = inject(ToastService);

  readonly visits = signal<VisitedMemberEntry[]>([]);
  readonly favourites = signal<UserProfileDto[]>([]);
  readonly vipMembers = signal<UserProfileDto[]>([]);
  readonly unreadMessages = signal<number>(0);
  readonly previewProfile = signal<UserProfileDto | null>(null);

  readonly favouriteIds = computed(() => new Set(this.favourites().map((f) => f.encryptedUserId)));

  private loadedForUser = '';

  ensureLoaded(): void {
    const user = this.auth.username().trim().toLowerCase();
    if (!user || this.loadedForUser === user) return;
    this.loadedForUser = user;
    this.loadFromStorage(user);
    this.refreshVipMembers();
    this.refreshUnreadCount();
  }

  clearMemory(clearPersisted = false): void {
    const user = this.loadedForUser || this.auth.username().trim().toLowerCase();
    this.loadedForUser = '';
    this.visits.set([]);
    this.favourites.set([]);
    this.vipMembers.set([]);
    this.unreadMessages.set(0);
    this.previewProfile.set(null);
    if (clearPersisted && user) {
      try {
        localStorage.removeItem(this.getStorageKey(user, 'visits'));
        localStorage.removeItem(this.getStorageKey(user, 'favs'));
      } catch {}
    }
  }

  refreshVipMembers(): void {
    this.api.get<PagedResult<UserProfileDto>>(ApiEndpoints.profiles.search, {
      minAge: 18,
      maxAge: 60,
      preferredGender: 'Everyone',
      orderBy: 'lastActive',
      page: 1,
      pageSize: 12
    }).subscribe((res) => {
      if (!res.success || !res.data?.items) return;
      const sorted = [...res.data.items].sort((a, b) => Number(b.isVerified) - Number(a.isVerified));
      this.vipMembers.set(sorted.slice(0, 3));
    });
  }

  refreshUnreadCount(): void {
    this.api.get<ConversationSummaryDto[]>(ApiEndpoints.chat.conversations).subscribe((res) => {
      if (!res.success || !res.data) return;
      const total = res.data.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
      this.unreadMessages.set(total);
    });
  }

  openProfile(profile: UserProfileDto): void {
    this.ensureLoaded();
    this.recordVisit(profile);
    this.previewProfile.set(profile);
  }

  closeProfile(): void {
    this.previewProfile.set(null);
  }

  recordVisit(profile: UserProfileDto): void {
    const entry: VisitedMemberEntry = {
      profile,
      visitedAtIso: new Date().toISOString()
    };
    this.visits.update((list) => {
      const filtered = list.filter((v) => v.profile.encryptedUserId !== profile.encryptedUserId);
      return [entry, ...filtered].slice(0, 50);
    });
    this.persist();
  }

  clearVisits(): void {
    this.visits.set([]);
    this.persist();
    this.toast.info('Visit history cleared.');
  }

  isFavourite(encryptedUserId: string): boolean {
    return this.favouriteIds().has(encryptedUserId);
  }

  toggleFavourite(profile: UserProfileDto): void {
    this.ensureLoaded();
    const exists = this.isFavourite(profile.encryptedUserId);
    if (exists) {
      this.favourites.update((list) => list.filter((f) => f.encryptedUserId !== profile.encryptedUserId));
      this.toast.info(`Removed ${profile.fullName} from Favourites.`);
    } else {
      this.favourites.update((list) => [profile, ...list]);
      this.toast.success(`Added ${profile.fullName} to Favourites ★`);
    }
    this.persist();
  }

  sendLike(profile: UserProfileDto, action: 'Like' | 'SuperLike' = 'Like'): void {
    this.api.post<{ isMatch: boolean; message: string }>(ApiEndpoints.matches.swipe, {
      targetUserToken: profile.encryptedUserId,
      action
    }).subscribe((res) => {
      if (!res.success) {
        this.toast.error(res.message || 'Could not send like.');
        return;
      }
      if (res.data?.isMatch) {
        this.toast.success(res.data.message);
      } else {
        this.toast.info(res.data?.message || `${action === 'SuperLike' ? 'Super Like' : 'Like'} sent to ${profile.fullName}.`);
      }
    });
  }

  private getStorageKey(user: string, kind: 'visits' | 'favs'): string {
    return `findrightperson_${kind}_${user}`;
  }

  private loadFromStorage(user: string): void {
    try {
      const vRaw = localStorage.getItem(this.getStorageKey(user, 'visits'));
      this.visits.set(vRaw ? JSON.parse(vRaw) : []);
      const fRaw = localStorage.getItem(this.getStorageKey(user, 'favs'));
      this.favourites.set(fRaw ? JSON.parse(fRaw) : []);
    } catch {
      this.visits.set([]);
      this.favourites.set([]);
    }
  }

  private persist(): void {
    const user = this.auth.username().trim().toLowerCase();
    if (!user) return;
    try {
      localStorage.setItem(this.getStorageKey(user, 'visits'), JSON.stringify(this.visits()));
      localStorage.setItem(this.getStorageKey(user, 'favs'), JSON.stringify(this.favourites()));
    } catch {}
  }
}
