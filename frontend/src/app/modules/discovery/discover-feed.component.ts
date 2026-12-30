import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { PagedResult } from '../../core/api-client/api-result.model';
import { DiscoveryCardDto, DiscoveryPreferencesDto, SwipeResultDto } from '../../core/models/api.models';
import { ToastService } from '../../core/services/toast.service';
import { SwipeActionType, SwipeDeckComponent } from './components/swipe-deck.component';

@Component({
  selector: 'app-discover-feed',
  standalone: true,
  imports: [FormsModule, SwipeDeckComponent],
  template: `
    <div class="max-w-4xl mx-auto w-full flex flex-col gap-3 md:h-full md:min-h-0">
      <div class="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div>
          <h1 class="text-xl sm:text-2xl font-extrabold tracking-tight">Discover People</h1>
          <p class="text-xs sm:text-sm opacity-70">Swipe through compatible profiles near you</p>
        </div>
        <button type="button" class="btn btn-outline btn-sm" (click)="showFilters.set(!showFilters())">
          🎚️ Filters
        </button>
      </div>

      @if (showFilters()) {
        <div class="card bg-base-100 border border-base-300 shadow p-3 sm:p-4 shrink-0">
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 items-end">
            <div>
              <label class="label"><span class="label-text text-xs font-bold">Min Age</span></label>
              <input type="number" min="18" max="99" class="input input-bordered input-sm w-full" [(ngModel)]="prefs.minAge" />
            </div>
            <div>
              <label class="label"><span class="label-text text-xs font-bold">Max Age</span></label>
              <input type="number" min="18" max="99" class="input input-bordered input-sm w-full" [(ngModel)]="prefs.maxAge" />
            </div>
            <div>
              <label class="label"><span class="label-text text-xs font-bold">Show Me</span></label>
              <select class="select select-bordered select-sm w-full" [(ngModel)]="prefs.preferredGender">
                <option value="Everyone">Everyone</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label class="label"><span class="label-text text-xs font-bold">Max Distance (km)</span></label>
              <input type="number" min="5" max="20000" class="input input-bordered input-sm w-full" [(ngModel)]="prefs.maxDistanceKm" />
            </div>
            <button type="button" class="btn btn-primary btn-sm" (click)="savePreferencesAndReload()">Apply</button>
            <button type="button" class="btn btn-outline btn-sm" (click)="clearFilters()">Clear Filters</button>
          </div>
        </div>
      }

      <div class="overflow-x-hidden md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 pb-2 sleek-scroll">
      @if (loading()) {
        <div class="flex justify-center py-16"><span class="loading loading-spinner loading-lg text-primary"></span></div>
      } @else if (cards().length > 0) {
        <app-swipe-deck [cards]="cards()" (swiped)="onSwipe(cards()[0], $event)" />
        <p class="text-center text-xs opacity-60 mt-2.5">{{ cards().length }} profile(s) remaining in current deck</p>
      } @else {
        <div class="card bg-base-100 border border-base-300 shadow p-10 text-center space-y-3">
          <h3 class="text-lg font-bold">You've seen everyone matching your current filters!</h3>
          <p class="text-sm opacity-70">Try expanding your distance or age range, or refresh to check new arrivals.</p>
          <div class="flex flex-wrap justify-center gap-2">
            <button type="button" class="btn btn-primary btn-sm" (click)="loadFeed()">Refresh Deck</button>
            <button type="button" class="btn btn-outline btn-sm" (click)="clearFilters()">Clear Filters</button>
          </div>
        </div>
      }
      </div>
    </div>
  `
})
export class DiscoverFeedComponent implements OnInit {
  private readonly api = inject(PortalApiService);
  private readonly toast = inject(ToastService);

  readonly cards = signal<DiscoveryCardDto[]>([]);
  readonly loading = signal(false);
  readonly showFilters = signal(false);

  prefs: DiscoveryPreferencesDto = {
    minAge: 18,
    maxAge: 60,
    preferredGender: 'Everyone',
    maxDistanceKm: 20000,
    interestFilter: ''
  };

  ngOnInit(): void {
    this.api.get<DiscoveryPreferencesDto>(ApiEndpoints.discovery.preferences).subscribe((res) => {
      if (res.success && res.data) this.prefs = { ...res.data };
      this.loadFeed();
    });
  }

  savePreferencesAndReload(): void {
    this.api.put<DiscoveryPreferencesDto>(ApiEndpoints.discovery.preferences, this.prefs).subscribe((res) => {
      if (res.success) this.toast.success('Preferences saved.');
      this.loadFeed();
    });
  }

  clearFilters(): void {
    this.prefs = {
      minAge: 18,
      maxAge: 60,
      preferredGender: 'Everyone',
      maxDistanceKm: 20000,
      interestFilter: ''
    };
    this.api.put<DiscoveryPreferencesDto>(ApiEndpoints.discovery.preferences, this.prefs).subscribe(() => {
      this.toast.info('Filters cleared.');
      this.loadFeed();
    });
  }

  loadFeed(): void {
    this.loading.set(true);
    this.api.get<PagedResult<DiscoveryCardDto>>(ApiEndpoints.discovery.feed, {
      minAge: this.prefs.minAge,
      maxAge: this.prefs.maxAge,
      preferredGender: this.prefs.preferredGender,
      maxDistanceKm: this.prefs.maxDistanceKm,
      interestFilter: this.prefs.interestFilter || '',
      page: 1,
      pageSize: 20
    }).subscribe((res) => {
      this.loading.set(false);
      if (res.success && res.data) this.cards.set(res.data.items);
    });
  }

  onSwipe(card: DiscoveryCardDto, action: SwipeActionType): void {
    this.api.post<SwipeResultDto>(ApiEndpoints.matches.swipe, {
      targetUserToken: card.encryptedUserId,
      action
    }).subscribe((res) => {
      if (!res.success) {
        this.toast.error(res.message || 'Swipe failed.');
        return;
      }
      this.cards.update((list) => list.slice(1));
      if (res.data?.isMatch) {
        this.toast.success(res.data.message);
      } else if (action !== 'Pass') {
        this.toast.info(res.data?.message || 'Request sent.');
      }
    });
  }
}
