import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { resolveMemberAvatar } from '../../core/utils/avatar-fallback';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PagedResult } from '../../core/api-client/api-result.model';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { AuthStore } from '../../core/auth/auth.store';
import { UserProfileDto } from '../../core/models/api.models';
import { FeatureFlagsService } from '../../core/services/feature-flags.service';
import { MemberActivityService } from '../../core/services/member-activity.service';

interface MapPin {
  member: UserProfileDto;
  offsetX: number;
  offsetY: number;
}

@Component({
  selector: 'app-nearby-map',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="max-w-6xl mx-auto w-full flex flex-col gap-3 md:h-full md:min-h-0">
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
        <div class="flex flex-wrap items-center justify-between gap-3 shrink-0">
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
            <select class="select select-sm font-semibold" [ngModel]="radiusKm()" (ngModelChange)="setRadius(+$event)">
              @if (!isPresetRadius(radiusKm())) {
                <option [value]="radiusKm()">{{ radiusKm() }} km</option>
              }
              <option [value]="25">25 km</option>
              <option [value]="100">100 km</option>
              <option [value]="250">250 km</option>
              <option [value]="500">500 km</option>
              <option [value]="1500">1500 km</option>
              <option [value]="5000">All India (5000 km)</option>
              <option [value]="20000">Global (20000 km)</option>
            </select>
          </div>
        </div>

        <!-- Clean Radar Map Canvas (matching user's uploaded reference) -->
        <div class="card p-0 overflow-hidden relative radar-viewport shrink-0 select-none"
             (wheel)="onRadarWheel($event)">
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
            <!-- Half-radius inner reference ring -->
            <div class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1/2 h-1/2 rounded-full border border-dashed border-rose-400/35"></div>
            <div class="absolute left-1/2 bottom-2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-white/95 border border-rose-300 shadow-sm text-[10px] font-bold text-rose-700 whitespace-nowrap">
              {{ radiusKm() }} km radius
            </div>
          </div>

          <!-- Center User Pulse Pin -->
          <div class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none">
            <span class="block w-14 h-14 rounded-full bg-rose-400/25 animate-ping"></span>
            <span class="w-4 h-4 rounded-full bg-rose-500 border-2 border-white shadow-md block absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"></span>
          </div>

          <!-- Real Member Pins (locked strictly inside the circle radius) -->
          @for (pin of pins(); track pin.member.encryptedUserId) {
            <button type="button"
                    (click)="$event.stopPropagation(); activity.openProfile(pin.member)"
                    [style.left]="'calc(50% + ' + pin.offsetX + 'px)'"
                    [style.top]="'calc(50% + ' + pin.offsetY + 'px)'"
                    [title]="'Click to view ' + pin.member.fullName + ' (' + pin.member.distanceKm + ' km)'"
                    class="absolute -translate-x-1/2 -translate-y-1/2 z-20 hover:z-50 focus-visible:z-50 flex flex-col items-center gap-0.5 group cursor-pointer focus:outline-none transition-[left,top] duration-200 ease-out">
              <span class="relative">
                <img [src]="resolveAvatar(pin.member)"
                     [alt]="pin.member.fullName"
                     class="rounded-full object-cover border-2 border-rose-500 shadow-md group-hover:scale-120 group-hover:border-base-content transition-transform bg-white"
                     [class.w-10]="pins().length <= 12"
                     [class.h-10]="pins().length <= 12"
                     [class.w-8]="pins().length > 12"
                     [class.h-8]="pins().length > 12" />
                @if (pin.member.isOnline) {
                  <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white absolute -bottom-0.5 -right-0.5"></span>
                }
              </span>
              @if (showNames()) {
                <span class="px-1.5 py-0 rounded-full bg-white/95 border border-base-content/30 shadow text-[9.5px] leading-tight font-bold text-neutral-900 whitespace-nowrap group-hover:border-base-content">
                  {{ pin.member.fullName.split(' ')[0] }} · {{ pin.member.distanceKm }} km
                </span>
              }
            </button>
          }

          <!-- Radius Controls (+5 km / -5 km) -->
          <div class="absolute right-4 top-4 flex flex-col rounded-xl bg-white/95 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] overflow-hidden z-30">
            <button type="button" class="w-9 h-9 font-extrabold text-lg text-neutral-900 hover:bg-rose-50 border-b border-base-content/20 disabled:opacity-40"
                    title="Expand zone +5 km" [disabled]="radiusKm() >= maxRadiusKm" (click)="expandRadius()">+</button>
            <button type="button" class="w-9 h-9 font-extrabold text-lg text-neutral-900 hover:bg-rose-50 disabled:opacity-40"
                    title="Shrink zone −5 km" [disabled]="radiusKm() <= minRadiusKm" (click)="shrinkRadius()">−</button>
            <div class="px-1 py-0.5 text-[9px] font-extrabold text-center text-rose-700 bg-rose-50/90 border-t border-base-content/15">
              ±5 km
            </div>
          </div>

          <!-- Bottom Legend / Selected City Bar -->
          <div class="absolute left-3 right-3 sm:right-auto sm:left-4 bottom-3 sm:bottom-4 flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-white/92 border border-base-content/40 shadow text-[10px] sm:text-[11px] font-semibold text-neutral-900 z-20 max-w-fit truncate">
            <span class="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-rose-500 shrink-0"></span>
            <span class="shrink-0">You</span>
            <span class="opacity-40 shrink-0">·</span>
            <span class="truncate">
              <span class="hidden sm:inline">Scroll or +/− (±5 km) · </span>Click pin for details
            </span>
          </div>
        </div>

        <!-- Compact List Strip Below Map -->
        @if (pins().length > 0) {
          <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 content-start md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 pb-1 sleek-scroll">
            @for (pin of pins(); track pin.member.encryptedUserId) {
              <button type="button"
                      (click)="activity.openProfile(pin.member)"
                      class="card p-3 flex-row items-center gap-3 text-left hover:-translate-y-0.5 transition-transform">
                <img [src]="resolveAvatar(pin.member)"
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
      height: clamp(290px, calc(100vh - 17.5rem), 460px);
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

  readonly minRadiusKm = 5;
  readonly maxRadiusKm = 20000;
  readonly stepKm = 5;
  private readonly presetRadii = [25, 100, 250, 500, 1500, 5000, 20000];

  readonly members = signal<UserProfileDto[]>([]);
  readonly radiusKm = signal(1500);
  readonly showNames = signal(true);

  readonly stage = computed(() => this.flags.stageOf('nearby_map'));
  readonly canAccess = computed(() => {
    const s = this.stage();
    if (s === 'Beta' || s === 'Live') return true;
    if (s === 'Alpha' && this.auth.isModerator()) return true;
    return false;
  });

  // Smooth radius-driven circle size: clearly expands on every +5 km click or scroll tick
  readonly ringDiameterPx = computed(() => {
    const km = Math.min(this.maxRadiusKm, Math.max(this.minRadiusKm, this.radiusKm()));
    const t = Math.log(km / this.minRadiusKm) / Math.log(this.maxRadiusKm / this.minRadiusKm);
    return Math.round(124 + t * 286);
  });

  // Pins are placed in true pixel coordinates strictly inside the circle radius
  readonly pins = computed<MapPin[]>(() => {
    const maxKm = this.radiusKm();
    const within = [...this.members()]
      .filter((m) => (m.distanceKm ?? 0) <= maxKm)
      .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));

    const ringRadius = this.ringDiameterPx() / 2;
    const pinMargin = within.length > 12 ? 22 : 28;
    const maxPinDist = Math.max(20, ringRadius - pinMargin);
    const minSep = within.length > 24 ? 32 : within.length > 12 ? 40 : 50;
    const placed: MapPin[] = [];

    within.forEach((member, idx) => {
      const norm = maxKm > 0 ? Math.min(1, Math.max(0, (member.distanceKm ?? 0) / maxKm)) : 0;
      const distPx = norm <= 0 ? 18 : Math.max(22, norm * maxPinDist);
      const angle = ((idx * 137.508) % 360) * (Math.PI / 180);
      let x = Math.cos(angle) * distPx;
      let y = Math.sin(angle) * distPx;

      // Repulsion pass keeps nearby pins clickable, then clamps strictly back inside the rose circle
      for (let iter = 0; iter < 5; iter++) {
        for (const other of placed) {
          const dx = x - other.offsetX;
          const dy = y - other.offsetY;
          const d = Math.hypot(dx, dy);
          if (d < minSep) {
            const pushAngle = d > 0.01 ? Math.atan2(dy, dx) : angle;
            const push = (minSep - d) * 0.52;
            x += Math.cos(pushAngle) * push;
            y += Math.sin(pushAngle) * push;
          }
        }
        const curDist = Math.hypot(x, y);
        if (curDist > maxPinDist) {
          const scale = maxPinDist / curDist;
          x *= scale;
          y *= scale;
        }
      }

      // Final hard clamp inside the circle & clear of the bottom radius pill
      const finalDist = Math.hypot(x, y);
      if (finalDist > maxPinDist) {
        const scale = maxPinDist / finalDist;
        x *= scale;
        y *= scale;
      }

      placed.push({ member, offsetX: Math.round(x), offsetY: Math.round(y) });
    });

    return placed;
  });

  ngOnInit(): void {
    this.flags.refresh();
    this.activity.ensureLoaded();
    this.api.get<PagedResult<UserProfileDto>>(ApiEndpoints.profiles.search, {
      minAge: 18,
      maxAge: 60,
      preferredGender: 'Everyone',
      orderBy: 'lastActive',
      page: 1,
      pageSize: 50
    }).subscribe((res) => {
      if (res.success && res.data?.items) {
        this.members.set(res.data.items);
      }
    });
  }

  isPresetRadius(km: number): boolean {
    return this.presetRadii.includes(km);
  }

  setRadius(km: number): void {
    const clamped = Math.min(this.maxRadiusKm, Math.max(this.minRadiusKm, Math.round(km)));
    this.radiusKm.set(clamped);
  }

  expandRadius(): void {
    this.setRadius(this.radiusKm() + this.stepKm);
  }

  shrinkRadius(): void {
    this.setRadius(this.radiusKm() - this.stepKm);
  }

  onRadarWheel(event: WheelEvent): void {
    event.preventDefault();
    if (event.deltaY === 0) return;
    if (event.deltaY < 0) {
      this.expandRadius();
    } else {
      this.shrinkRadius();
    }
  }

  resolveAvatar(member: UserProfileDto): string {
    return resolveMemberAvatar(member.avatarUrl, member.fullName, member.encryptedUserId);
  }
}
