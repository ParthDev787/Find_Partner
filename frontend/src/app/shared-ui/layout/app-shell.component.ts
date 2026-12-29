import { Component, OnInit, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { AuthStore } from '../../core/auth/auth.store';
import { CryptoService } from '../../core/services/crypto.service';
import { RealtimeService } from '../../core/services/realtime.service';
import { ThemeService } from '../../core/services/theme.service';
import { ReportModalComponent } from '../components/report-modal.component';

interface NavLinkItem {
  label: string;
  route: string;
  icon: string;
  adminOnly?: boolean;
}

@Component({
  selector: 'app-shell-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ReportModalComponent],
  template: `
    <div class="min-h-screen flex flex-col">
      <!-- Top Navbar -->
      <header class="navbar bg-base-100 border-b border-base-300 sticky top-0 z-30 px-4">
        <div class="flex-1 gap-3">
          <a routerLink="/discover" class="text-xl font-extrabold tracking-tight text-primary">
            💖 FindRightPerson
          </a>
          @if (realtime.connected()) {
            <span class="badge badge-success badge-xs">Live</span>
          }
        </div>

        <div class="flex items-center gap-2">
          <!-- 21+ DaisyUI Theme Switcher -->
          <div class="dropdown dropdown-end">
            <div tabindex="0" role="button" class="btn btn-ghost btn-sm">
              🎨 {{ theme.currentTheme() }}
            </div>
            <ul tabindex="0" class="dropdown-content menu bg-base-100 rounded-box z-50 w-44 p-2 shadow-xl max-h-72 overflow-y-auto border border-base-300">
              @for (t of theme.themes; track t) {
                <li>
                  <button type="button" [class.active]="theme.currentTheme() === t" (click)="theme.setTheme(t)">
                    {{ t }}
                  </button>
                </li>
              }
            </ul>
          </div>

          <div class="dropdown dropdown-end">
            <div tabindex="0" role="button" class="btn btn-ghost btn-sm gap-2">
              <span class="font-semibold">{{ auth.fullName() || auth.username() }}</span>
              <span class="badge badge-outline badge-xs">{{ auth.roles()[0] || 'Member' }}</span>
            </div>
            <ul tabindex="0" class="dropdown-content menu bg-base-100 rounded-box z-50 w-48 p-2 shadow-xl border border-base-300">
              <li><a routerLink="/profiles/me">My Profile &amp; Photos</a></li>
              <li><a routerLink="/subscriptions">Plans &amp; Quotas</a></li>
              <li><a routerLink="/safety">Safety Center</a></li>
              @if (auth.isModerator()) {
                <li><a routerLink="/admin">Admin Portal</a></li>
              }
              <li><button type="button" class="text-error" (click)="logout()">Logout</button></li>
            </ul>
          </div>
        </div>
      </header>

      <div class="flex flex-1">
        <!-- Desktop Sidebar -->
        <aside class="hidden md:flex flex-col w-60 bg-base-100 border-r border-base-300 p-3 gap-1">
          @for (item of visibleLinks(); track item.route) {
            <a [routerLink]="item.route"
               routerLinkActive="bg-primary text-primary-content font-semibold"
               class="btn btn-ghost justify-start btn-sm gap-2">
              <span>{{ item.icon }}</span>
              <span>{{ item.label }}</span>
            </a>
          }
        </aside>

        <!-- Main Page Content -->
        <main class="flex-1 p-4 md:p-6 pb-24 md:pb-8 overflow-x-hidden">
          <router-outlet />
        </main>
      </div>

      <!-- Mobile Bottom Navigation -->
      <nav class="btm-nav btm-nav-sm md:hidden bg-base-100 border-t border-base-300 z-30">
        @for (item of mobileLinks(); track item.route) {
          <a [routerLink]="item.route" routerLinkActive="active text-primary">
            <span class="text-base">{{ item.icon }}</span>
            <span class="btm-nav-label text-[11px]">{{ item.label }}</span>
          </a>
        }
      </nav>

      <app-report-modal />
    </div>
  `
})
export class AppShellComponent implements OnInit {
  readonly auth = inject(AuthStore);
  readonly theme = inject(ThemeService);
  readonly realtime = inject(RealtimeService);
  private readonly api = inject(PortalApiService);
  private readonly crypto = inject(CryptoService);
  private readonly router = inject(Router);

  private readonly navItems: NavLinkItem[] = [
    { label: 'Discover', route: '/discover', icon: '🔥' },
    { label: 'Matches & Likes', route: '/matches', icon: '❤️' },
    { label: 'Encrypted Chat', route: '/chat', icon: '🔒' },
    { label: 'My Profile', route: '/profiles/me', icon: '👤' },
    { label: 'Plans', route: '/subscriptions', icon: '💎' },
    { label: 'Safety Center', route: '/safety', icon: '🛡️' },
    { label: 'Admin Portal', route: '/admin', icon: '⚙️', adminOnly: true }
  ];

  ngOnInit(): void {
    if (this.auth.isAuthenticated()) {
      this.realtime.connect();
      this.crypto.initializeIdentity(this.auth.username());
    }
  }

  visibleLinks(): NavLinkItem[] {
    return this.navItems.filter((i) => !i.adminOnly || this.auth.isModerator());
  }

  mobileLinks(): NavLinkItem[] {
    return this.visibleLinks().slice(0, 5);
  }

  logout(): void {
    this.api.post(ApiEndpoints.auth.logout).subscribe({ error: () => {} });
    this.realtime.disconnect();
    this.crypto.clearSession();
    this.auth.clear();
    this.router.navigateByUrl('/auth/login');
  }
}
