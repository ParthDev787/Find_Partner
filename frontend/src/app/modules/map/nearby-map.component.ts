import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PagedResult } from '../../core/api-client/api-result.model';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { AuthStore } from '../../core/auth/auth.store';
import { UserProfileDto } from '../../core/models/api.models';
import { FeatureFlagsService } from '../../core/services/feature-flags.service';
import { MemberActivityService } from '../../core/services/member-activity.service';

interface MapPin {
  member: UserProfileDto;
  xPercent: number;
  yPercent: number;
}

@Component({
  selector: 'app-nearby-map',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="max-w-6xl mx-auto space-y-5">
      @if (!canAccess()) {
        <div class="card p-10 text-center space-y-3">
          <h2 class="text-xl font-extrabold">Nearby Radar Map isn't live yet</h2>
          <p class="text-sm opacity-70">
            This feature is currently in internal testing. Once an Admin approves it for <b>Beta</b> or <b>Live</b>, it will appear here for everyone.
          </p>
          <div>
            <a routerLink="/discover" class="btn btn-primary btn-sm">Back to Discover</a>
          </div>
        </div>
      } @else {
        <!-- Header + Stage Badge + Controls -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="flex items-center gap-2">
              <h1 class="text-2xl font-extrabold tracking-tight">Nearby Radar Map</h1>
              @if (stage() === 'Alpha') {
                <span class="badge bg-warning text-warning-content border-2 border-base-content badge-sm font-bold">
                  ALPHA · Admin Preview
                </span>
              } @else if (stage() === 'Beta') {
                <span class="badge bg-accent text-accent-content border-2 border-base-content badge-sm font-bold">
                  BETA
                </span>
              }
            </div>
            <p class="text-sm opacity-70">
              Showing {{ pins().length }} member(s) within <b>{{ radiusKm() }} km</b>
              @if (stage() !== 'Live') {
                <span> · Controlled via Admin Feature Rollout</span>
              }
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <label class="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-base-100/75 border-2 border-base-content cursor-pointer text-xs font-bold">
              <span>Show names</span>
              <input type="checkbox" class="toggle toggle-xs toggle-primary"
                     [checked]="showNames()" (change)="showNames.set(!showNames())" />
            </label>
            <select class="select select-sm font-semibold" [ngModel]="radiusKm()" (ngModelChange)="radiusKm.set(+$event)">
              <option [value]="25">25 km</option>
              <option [value]="100">100 km</option>
              <option [value]="250">250 km</option>
              <option [value]="500">500 km</option>
              <option [value]="1500">1500 km</option>
              <option [value]="5000">All India (5000 km)</option>
            </select>
          </div>
        </div>

        <!-- Clean Radar Map Canvas (matching user's uploaded reference) -->
        <div class="card p-0 overflow-hidden relative radar-viewport">
          <!-- Subtle minimal road/grid SVG backdrop -->
          <svg class="absolute inset-0 w-full h-full pointer-events-none opacity-45" viewBox="0 0 1000 560" preserveAspectRatio="xMidYMid slice">
            <g stroke="#d4c7ce" stroke-width="1.4" fill="none">
              <path d="M0 110 Q240 160 520 120 T1000 180" />
              <path d="M0 280 Q280 230 500 280 T1000 260" />
              <path d="M0 440 Q320 390 610 450 T1000 410" />
              <path d="M180 0 Q220 220 140 560" />
              <path d="M460 0 Q510 260 440 560" />
              <path d="M740 0 Q690 250 800 560" />
            </g>
            <g stroke="#e6dce1" stroke-width="1" fill="none" stroke-dasharray="5 6">
              <line x1="0" y1="280" x2="1000" y2="280" />
              <line x1="500" y1="0" x2="500" y2="560" />
            </g>
          </svg>

          <!-- Translucent Soft-Rose Radius Circle -->
          <div class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none radar-ring"
               [style.width.px]="ringDiameterPx()"
               [style.height.px]="ringDiameterPx()">
            <div class="absolute left-1/2 -bottom-4 -translate-x-1/2 px-3 py-0.5 rounded-full bg-white/95 border border-rose-300 shadow-sm text-[11px] font-bold text-rose-700 whitespace-nowrap">
              {{ radiusKm() }} km radius
            </div>
          </div>

          <!-- Center User Pulse Pin -->
          <div class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none">
            <span class="block w-14 h-14 rounded-full bg-rose-400/25 animate-ping"></span>
            <span class="w-4 h-4 rounded-full bg-rose-500 border-2 border-white shadow-md block absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"></span>
          </div>

          <!-- Real Member Pins -->
          @for (pin of pins(); track pin.member.encryptedUserId) {
            <button type="button"
                    (click)="activity.openProfile(pin.member)"
                    [style.left.%]="pin.xPercent"
                    [style.top.%]="pin.yPercent"
                    class="absolute -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1 group cursor-pointer focus:outline-none">
              <span class="relative">
                <img [src]="resolveAvatar(pin.member.avatarUrl)"
                     [alt]="pin.member.fullName"
                     class="w-11 h-11 rounded-full object-cover border-2 border-rose-500 shadow-lg group-hover:scale-115 transition-transform bg-white" />
                @if (pin.member.isOnline) {
                  <span class="w-3 h-3 rounded-full bg-emerald-500 border-2 border-white absolute -bottom-0.5 -right-0.5"></span>
                }
              </span>
              @if (showNames()) {
                <span class="px-2 py-0.5 rounded-full bg-white/95 border border-base-content/30 shadow text-[10px] font-bold text-neutral-900 whitespace-nowrap">
                  {{ pin.member.fullName.split(' ')[0] }} · {{ pin.member.distanceKm }} km
                </span>
              }
            </button>
          }

          <!-- Zoom Controls (+ / -) -->
          <div class="absolute right-4 top-4 flex flex-col rounded-xl bg-white/95 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] overflow-hidden z-30">
            <button type="button" class="w-9 h-9 font-extrabold text-lg text-neutral-900 hover:bg-rose-50 border-b border-base-content/20"
                    title="Zoom In" (click)="zoomIn()">+</button>
            <button type="button" class="w-9 h-9 font-extrabold text-lg text-neutral-900 hover:bg-rose-50"
                    title="Zoom Out" (click)="zoomOut()">−</button>
          </div>

          <!-- Bottom Legend / Selected City Bar -->
          <div class="absolute left-4 bottom-4 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/92 border border-base-content/40 shadow text-[11px] font-semibold text-neutral-900 z-20">
            <span class="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
            <span>You</span>
            <span class="opacity-40">·</span>
            <span>Click any avatar pin to inspect &amp; like</span>
          </div>
        </div>

        <!-- Compact List Strip Below Map -->
        @if (pins().length > 0) {
          <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            @for (pin of pins(); track pin.member.encryptedUserId) {
              <button type="button"
                      (click)="activity.openProfile(pin.member)"
                      class="card p-3 flex-row items-center gap-3 text-left hover:-translate-y-0.5 transition-transform">
                <img [src]="resolveAvatar(pin.member.avatarUrl)"
                     [alt]="pin.member.fullName"
                     class="w-11 h-11 rounded-xl object-cover border-2 border-base-content shrink-0" />
                <div class="min-w-0">
                  <div class="font-bold text-xs truncate">{{ pin.member.fullName }}, {{ pin.member.age }}</div>
                  <div class="text-[11px] opacity-70 truncate">📍 {{ pin.member.city }} · {{ pin.member.distanceKm }} km</div>
                </div>
              </button>
            }
          </div>
        }
      }
    </div>
  `,
  styles: [`
    .radar-viewport {
      height: clamp(360px, calc(100vh - 15.5rem), 520px);
      background: linear-gradient(145deg, #fbf7f8 0%, #f5f0f2 45%, #f9f5f6 100%) !important;
    }

    .radar-ring {
      background: radial-gradient(circle, rgba(244, 63, 94, 0.22) 0%, rgba(251, 113, 133, 0.14) 52%, rgba(254, 205, 211, 0.08) 100%);
      border: 2px solid rgba(244, 63, 94, 0.48);
      box-shadow: 0 0 40px rgba(244, 63, 94, 0.16);
      transition: width 0.28s ease, height 0.28s ease;
    }
  `]
})
export class NearbyMapComponent implements OnInit {
  private readonly api = inject(PortalApiService);
  private readonly auth = inject(AuthStore);
  readonly flags = inject(FeatureFlagsService);
  readonly activity = inject(MemberActivityService);

  readonly members = signal<UserProfileDto[]>([]);
  readonly radiusKm = signal(250);
  readonly zoomLevel = signal(1);
  readonly showNames = signal(true);

  readonly stage = computed(() => this.flags.stageOf('nearby_map'));
  readonly canAccess = computed(() => {
    const s = this.stage();
    if (s === 'Beta' || s === 'Live') return true;
    if (s === 'Alpha' && this.auth.isModerator()) return true;
    return false;
  });

  readonly ringDiameterPx = computed(() => {
    const base = 270;
    return Math.round(Math.min(440, Math.max(170, base * this.zoomLevel())));
  });

  readonly pins = computed<MapPin[]>(() => {
    const maxKm = this.radiusKm();
    const within = this.members().filter((m) => (m.distanceKm ?? 0) <= maxKm);
    return within.map((member, idx) => {
      const ratio = maxKm > 0 ? Math.min(0.88, Math.max(0.22, (member.distanceKm || 15) / maxKm)) : 0.4;
      const angle = ((idx * 137.5) % 360) * (Math.PI / 180); // golden-angle spread prevents overlapping pins
      const rx = 20 * ratio * this.zoomLevel();
      const ry = 32 * ratio * this.zoomLevel();
      const xPercent = Math.min(90, Math.max(10, 50 + Math.cos(angle) * rx));
      const yPercent = Math.min(86, Math.max(14, 50 + Math.sin(angle) * ry));
      return { member, xPercent, yPercent };
    });
  });

  ngOnInit(): void {
    this.flags.refresh();
    this.activity.ensureLoaded();
    this.api.get<PagedResult<UserProfileDto>>(ApiEndpoints.profiles.search, {
      minAge: 18,
      maxAge: 99,
      preferredGender: 'Everyone',
      orderBy: 'lastActive',
      page: 1,
      pageSize: 30
    }).subscribe((res) => {
      if (res.success && res.data?.items) {
        this.members.set(res.data.items);
      }
    });
  }

  zoomIn(): void {
    this.zoomLevel.update((z) => Math.min(1.5, Number((z + 0.15).toFixed(2))));
  }

  zoomOut(): void {
    this.zoomLevel.update((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))));
  }

  resolveAvatar(url?: string): string {
    if (!url) return 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200';
    return url.startsWith('/uploads/') ? `${environment.websiteApiBaseUrl}${url}` : url;
  }
}
