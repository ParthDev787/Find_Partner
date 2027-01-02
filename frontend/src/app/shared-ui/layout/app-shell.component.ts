import { Component, OnDestroy, OnInit, effect, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { AuthStore } from '../../core/auth/auth.store';
import { UserProfileDto } from '../../core/models/api.models';
import { AdminRealtimeService } from '../../core/services/admin-realtime.service';
import { CryptoService } from '../../core/services/crypto.service';
import { FeatureFlagsService } from '../../core/services/feature-flags.service';
import { MemberActivityService } from '../../core/services/member-activity.service';
import { RealtimeService } from '../../core/services/realtime.service';
import { ThemeService } from '../../core/services/theme.service';
import { resolveMemberAvatar } from '../../core/utils/avatar-fallback';
import { MemberPreviewModalComponent } from '../components/member-preview-modal.component';
import { ReportModalComponent } from '../components/report-modal.component';

interface NavLinkItem {
  label: string;
  shortLabel: string;
  route: string;
  iconKey:
  | 'home'
  | 'search'
  | 'message'
  | 'visit'
  | 'likes'
  | 'favourite'
  | 'cams'
  | 'map'
  | 'dashboard'
  | 'safety'
  | 'profile'
  | 'apis'
  | 'roles'
  | 'photos'
  | 'feedback'
  | 'features'
  | 'audit';
  featureKey?: string;
}

@Component({
  selector: 'app-shell-layout',
  standalone: true,
  imports: [NgTemplateOutlet, RouterOutlet, RouterLink, RouterLinkActive, ReportModalComponent, MemberPreviewModalComponent],
  template: `
    <div class="min-h-screen md:h-screen md:overflow-hidden overflow-x-clip flex flex-col bg-transparent">
      <!-- Frosted Glass Top Navbar (Mobile / Tablet / Laptop responsive) -->
      <header class="w-full shrink-0 sticky top-0 z-40 glass-nav">
        <div class="flex items-center px-2.5 sm:px-5 lg:px-8 max-w-7xl mx-auto h-14 sm:h-16 gap-2 sm:gap-4">
          <!-- Mobile Sidebar Drawer Button -->
          <button type="button"
                  aria-label="Open menu"
                  (click)="drawerOpen.set(true)"
                  class="btn btn-square btn-sm md:hidden bg-base-100/80 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] rounded-xl shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.2" stroke="currentColor" class="size-5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
            </svg>
          </button>

          <!-- Brand Logo -->
          <a [routerLink]="auth.isModerator() ? '/admin' : '/discover'"
             class="flex items-center gap-2 sm:gap-2.5 lg:pr-4 hover:opacity-85 transition-opacity min-w-0 shrink">
            <span class="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-accent border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] flex items-center justify-center text-accent-content shrink-0">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="size-4 sm:size-5">
                <path d="m11.645 20.91-.007-.003-.022-.012a15.247 15.247 0 0 1-.383-.218 25.18 25.18 0 0 1-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0 1 12 5.052 5.5 5.5 0 0 1 16.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 0 1-4.244 3.17 15.247 15.247 0 0 1-.383.219l-.022.012-.007.004-.003.001a.752.752 0 0 1-.704 0l-.003-.001Z" />
              </svg>
            </span>
            <span class="text-sm sm:text-lg lg:text-xl font-extrabold tracking-tight text-base-content truncate">
              FindRightPerson
            </span>
          </a>

          <!-- Quick Top Pill Links (laptop/desktop lg+) -->
          <nav class="hidden lg:flex items-center gap-2 text-sm font-semibold">
            @if (auth.isModerator()) {
              <a routerLink="/admin"
                 routerLinkActive="bg-accent text-accent-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)]"
                 [routerLinkActiveOptions]="{ exact: true }"
                 class="px-3.5 py-1.5 rounded-xl hover:bg-base-100/60 transition-all">
                Dashboard
              </a>
              <a routerLink="/admin/features"
                 routerLinkActive="bg-accent text-accent-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)]"
                 class="px-3.5 py-1.5 rounded-xl hover:bg-base-100/60 transition-all">
                Features
              </a>
              <a routerLink="/admin/audit"
                 routerLinkActive="bg-accent text-accent-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)]"
                 class="px-3.5 py-1.5 rounded-xl hover:bg-base-100/60 transition-all">
                Audit &amp; Logs
              </a>
              @if (featureFlags.isVisible('nearby_map')) {
                <a routerLink="/map"
                   routerLinkActive="bg-accent text-accent-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)]"
                   class="px-3.5 py-1.5 rounded-xl hover:bg-base-100/60 transition-all">
                  Nearby Map
                </a>
              }
            } @else {
              <a routerLink="/discover"
                 routerLinkActive="bg-accent text-accent-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)]"
                 class="px-3.5 py-1.5 rounded-xl hover:bg-base-100/60 transition-all">
                Home
              </a>
              <a routerLink="/search"
                 routerLinkActive="bg-accent text-accent-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)]"
                 class="px-3.5 py-1.5 rounded-xl hover:bg-base-100/60 transition-all">
                Search
              </a>
              <a routerLink="/matches"
                 routerLinkActive="bg-accent text-accent-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)]"
                 class="px-3.5 py-1.5 rounded-xl hover:bg-base-100/60 transition-all">
                Likes
              </a>
              <a routerLink="/chat"
                 routerLinkActive="bg-accent text-accent-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)]"
                 class="px-3.5 py-1.5 rounded-xl hover:bg-base-100/60 transition-all flex items-center gap-1.5">
                <span>Messages</span>
                @if (activity.unreadMessages() > 0) {
                  <span class="min-w-5 h-5 px-1 rounded-full bg-gradient-to-r from-orange-500 to-rose-500 text-white text-[11px] font-bold flex items-center justify-center">
                    {{ activity.unreadMessages() }}
                  </span>
                }
              </a>
            }
          </nav>

          @if (auth.isModerator() ? adminRealtime.connected() : realtime.connected()) {
            <span class="badge bg-success text-success-content border-2 border-base-content badge-sm gap-1 hidden md:inline-flex shrink-0">
              <span class="w-1.5 h-1.5 rounded-full bg-current animate-pulse"></span>
              Live
            </span>
          }

          <!-- Right Actions -->
          <div class="flex items-center ml-auto gap-1.5 sm:gap-3 shrink-0">
            <!-- Theme Swatch Dropdown -->
            <div class="dropdown dropdown-end">
              <button tabindex="0" type="button"
                      aria-label="Change theme"
                      class="btn btn-sm bg-base-100/75 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] hover:-translate-y-0.5 transition-all gap-1.5 rounded-xl capitalize px-2 sm:px-3">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2"
                     stroke="currentColor" class="size-4">
                  <path stroke-linecap="round" stroke-linejoin="round"
                        d="M9.53 16.122a3 3 0 0 0-5.78 1.128 2.25 2.25 0 0 1-2.4 2.245 4.5 4.5 0 0 0 8.4-2.245c0-.399-.078-.78-.22-1.128Zm0 0a15.998 15.998 0 0 0 3.388-1.62m-5.043-.025a15.994 15.994 0 0 1 1.622-3.395m3.42 3.42a15.995 15.995 0 0 0 4.764-4.648l3.876-5.814a1.151 1.151 0 0 0-1.597-1.597L14.146 6.32a15.996 15.996 0 0 0-4.649 4.763m3.42 3.42a6.776 6.776 0 0 0-3.42-3.42" />
                </svg>
                <span class="hidden sm:inline text-xs font-bold">{{ theme.currentTheme() }}</span>
              </button>
              <ul tabindex="0"
                  class="dropdown-content menu rounded-2xl z-50 w-48 p-2 max-h-72 overflow-y-auto sleek-scroll mt-3">
                @for (t of theme.themes; track t) {
                  <li>
                    <button type="button" class="capitalize justify-between rounded-xl"
                            [class.bg-accent]="theme.currentTheme() === t"
                            [class.text-accent-content]="theme.currentTheme() === t"
                            [class.font-bold]="theme.currentTheme() === t"
                            (click)="theme.setTheme(t)">
                      <span>{{ t }}</span>
                      @if (theme.currentTheme() === t) {
                        <span class="badge bg-accent-content text-accent border-none badge-xs">On</span>
                      }
                    </button>
                  </li>
                }
              </ul>
            </div>

            <!-- User Profile Dropdown -->
            <div class="dropdown dropdown-end">
              <div tabindex="0" role="button" class="flex items-center gap-2 cursor-pointer group">
                <div class="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-secondary border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] overflow-hidden flex items-center justify-center font-extrabold text-xs sm:text-sm text-secondary-content uppercase group-hover:-translate-y-0.5 transition-transform shrink-0">
                  @if (auth.avatarUrl() && !avatarBroken()) {
                    <img [src]="resolveAvatar(auth.avatarUrl())"
                         [alt]="auth.fullName() || auth.username()"
                         (error)="avatarBroken.set(true)"
                         class="w-full h-full object-cover" />
                  } @else {
                    {{ (auth.fullName() || auth.username() || 'U').slice(0, 1) }}
                  }
                </div>
                <div class="hidden md:flex flex-col leading-tight text-left max-w-[140px]">
                  <span class="font-bold text-sm text-base-content truncate">{{ auth.fullName() || auth.username() }}</span>
                  <span class="text-[11px] opacity-70 font-semibold truncate">
                    {{ auth.isModerator() ? (auth.roles()[0] || 'Admin').toUpperCase() : '@' + auth.username() }}
                  </span>
                </div>
              </div>
              <ul tabindex="0" class="dropdown-content menu rounded-2xl z-50 w-52 p-2 mt-3">
                @if (auth.isModerator()) {
                  <li><a routerLink="/admin" class="rounded-xl font-bold">Admin Dashboard</a></li>
                }
                <li><a routerLink="/profiles/me" class="rounded-xl">My Profile &amp; Photos</a></li>
                @if (!auth.isModerator()) {
                  <li><a routerLink="/subscriptions" class="rounded-xl">Plans &amp; Upgrades</a></li>
                }
                <li><a routerLink="/safety" class="rounded-xl">Safety Center</a></li>
                <li class="border-t border-base-content/15 mt-1 pt-1">
                  <button type="button" class="text-error font-bold rounded-xl" (click)="logout()">Log out</button>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </header>

      <!-- Reusable Sidebar Inner Content Template -->
      <ng-template #sidebarInner>
        @if (auth.isModerator()) {
          <nav class="flex flex-col gap-1">
            <!-- Admin Dashboard Home -->
            <a routerLink="/admin"
               (click)="drawerOpen.set(false)"
               routerLinkActive="bg-base-100/90 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] font-bold"
               [routerLinkActiveOptions]="{ exact: true }"
               class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold border-2 border-transparent hover:bg-base-100/60 transition-all">
              <span class="shrink-0 text-rose-500">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />
                </svg>
              </span>
              <span class="flex-1 truncate">Dashboard</span>
            </a>

            <!-- Dropdown 1: Permissions (Portal APIs + Roles & Users) -->
            <div class="rounded-xl border-2 border-transparent"
                 [class.bg-base-100/35]="permissionsOpen()">
              <button type="button"
                      (click)="permissionsOpen.set(!permissionsOpen())"
                      class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold hover:bg-base-100/60 transition-all text-left">
                <span class="shrink-0 text-rose-500">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1 1 21.75 8.25Z" />
                  </svg>
                </span>
                <span class="flex-1 truncate">Permissions</span>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.2" stroke="currentColor"
                     class="size-4 shrink-0 transition-transform duration-200 opacity-70"
                     [class.rotate-180]="permissionsOpen()">
                  <path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                </svg>
              </button>
              @if (permissionsOpen()) {
                <div class="pl-4 pr-1 pb-1.5 flex flex-col gap-0.5">
                  <a routerLink="/admin/apis"
                     (click)="drawerOpen.set(false)"
                     routerLinkActive="bg-base-100/90 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] font-bold"
                     class="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold border-2 border-transparent hover:bg-base-100/60 transition-all">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-4 shrink-0 text-rose-500">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" />
                    </svg>
                    <span class="truncate">Portal APIs</span>
                  </a>
                  <a routerLink="/admin/roles"
                     (click)="drawerOpen.set(false)"
                     routerLinkActive="bg-base-100/90 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] font-bold"
                     class="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold border-2 border-transparent hover:bg-base-100/60 transition-all">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-4 shrink-0 text-rose-500">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
                    </svg>
                    <span class="truncate">Roles &amp; Users</span>
                  </a>
                </div>
              }
            </div>

            <!-- Dropdown 2: User Moderation (Photos + Safety + Feedback) -->
            <div class="rounded-xl border-2 border-transparent"
                 [class.bg-base-100/35]="moderationOpen()">
              <button type="button"
                      (click)="moderationOpen.set(!moderationOpen())"
                      class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold hover:bg-base-100/60 transition-all text-left">
                <span class="shrink-0 text-rose-500">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
                  </svg>
                </span>
                <span class="flex-1 truncate">User Moderation</span>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.2" stroke="currentColor"
                     class="size-4 shrink-0 transition-transform duration-200 opacity-70"
                     [class.rotate-180]="moderationOpen()">
                  <path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                </svg>
              </button>
              @if (moderationOpen()) {
                <div class="pl-4 pr-1 pb-1.5 flex flex-col gap-0.5">
                  <a routerLink="/admin/safety"
                     (click)="drawerOpen.set(false)"
                     routerLinkActive="bg-base-100/90 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] font-bold"
                     class="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold border-2 border-transparent hover:bg-base-100/60 transition-all">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-4 shrink-0 text-rose-500">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                    </svg>
                    <span class="truncate">Safety</span>
                  </a>
                  <a routerLink="/admin/feedback"
                     (click)="drawerOpen.set(false)"
                     routerLinkActive="bg-base-100/90 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] font-bold"
                     class="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold border-2 border-transparent hover:bg-base-100/60 transition-all">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-4 shrink-0 text-rose-500">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" />
                    </svg>
                    <span class="truncate">Feedback</span>
                  </a>
                </div>
              }
            </div>

            <!-- Direct Admin Items: Features + Audit & Logs -->
            <a routerLink="/admin/features"
               (click)="drawerOpen.set(false)"
               routerLinkActive="bg-base-100/90 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] font-bold"
               class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold border-2 border-transparent hover:bg-base-100/60 transition-all">
              <span class="shrink-0 text-rose-500">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M3 3v1.5M3 21v-6m0 0 2.77-.693a9 9 0 0 1 6.208.682l.108.054a9 9 0 0 0 6.086.71l3.114-.732a48.524 48.524 0 0 1-.005-10.499l-3.11.732a9 9 0 0 1-6.085-.711l-.108-.054a9 9 0 0 0-6.208-.682L3 4.5M3 15V4.5" />
                </svg>
              </span>
              <span class="flex-1 truncate">Features</span>
            </a>

            <a routerLink="/admin/audit"
               (click)="drawerOpen.set(false)"
               routerLinkActive="bg-base-100/90 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] font-bold"
               class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold border-2 border-transparent hover:bg-base-100/60 transition-all">
              <span class="shrink-0 text-rose-500">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
                </svg>
              </span>
              <span class="flex-1 truncate">Audit &amp; Logs</span>
            </a>

            @if (featureFlags.isVisible('nearby_map')) {
              <a routerLink="/map"
                 (click)="drawerOpen.set(false)"
                 routerLinkActive="bg-base-100/90 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] font-bold"
                 class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold border-2 border-transparent hover:bg-base-100/60 transition-all">
                <span class="shrink-0 text-rose-500">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                    <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
                  </svg>
                </span>
                <span class="flex-1 truncate">Nearby Map</span>
                @if (featureBadge('nearby_map'); as stageBadge) {
                  <span class="badge border border-base-content badge-xs text-[9px] font-bold"
                        [class.bg-warning]="stageBadge === 'Alpha'"
                        [class.text-warning-content]="stageBadge === 'Alpha'"
                        [class.bg-accent]="stageBadge === 'Beta'"
                        [class.text-accent-content]="stageBadge === 'Beta'">
                    {{ stageBadge }}
                  </span>
                }
              </a>
            }

            <a routerLink="/profiles/me"
               (click)="drawerOpen.set(false)"
               routerLinkActive="bg-base-100/90 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] font-bold"
               class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold border-2 border-transparent hover:bg-base-100/60 transition-all">
              <span class="shrink-0 text-rose-500">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
                </svg>
              </span>
              <span class="flex-1 truncate">My Profile</span>
            </a>

            <button type="button"
                    (click)="drawerOpen.set(false); logout()"
                    class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold border-2 border-transparent hover:bg-error/15 transition-all text-left mt-1 border-t border-base-content/10 pt-3">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5 text-rose-500 shrink-0">
                <path stroke-linecap="round" stroke-linejoin="round" d="M5.636 5.636a9 9 0 1 0 12.728 0M12 3v9" />
              </svg>
              <span>Log out</span>
            </button>
          </nav>
        } @else {
        <nav class="flex flex-col gap-0.5">
          @for (item of visibleNavItems(); track item.route) {
            <a [routerLink]="item.route"
               (click)="drawerOpen.set(false)"
               routerLinkActive="bg-base-100/90 border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] font-bold"
               class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold border-2 border-transparent hover:bg-base-100/60 transition-all">
              <span class="shrink-0 text-rose-500">
                @switch (item.iconKey) {
                  @case ('home') {
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="m2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
                    </svg>
                  }
                  @case ('search') {
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                    </svg>
                  }
                  @case ('message') {
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M8.625 12a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 0 1-2.555-.337A5.972 5.972 0 0 1 5.41 20.97a5.969 5.969 0 0 1-.474-.065 4.48 4.48 0 0 0 .978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25Z" />
                    </svg>
                  }
                  @case ('visit') {
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                      <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                    </svg>
                  }
                  @case ('likes') {
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z" />
                    </svg>
                  }
                  @case ('favourite') {
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
                    </svg>
                  }
                  @case ('cams') {
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="m15.75 10.5 4.72-4.72a.75.75 0 0 1 1.28.53v11.38a.75.75 0 0 1-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25h-9A2.25 2.25 0 0 0 2.25 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z" />
                    </svg>
                  }
                  @case ('map') {
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                      <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
                    </svg>
                  }
                  @case ('dashboard') {
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />
                    </svg>
                  }
                  @case ('safety') {
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
                    </svg>
                  }
                  @case ('profile') {
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
                    </svg>
                  }
                }
              </span>
              <span class="flex-1 truncate">{{ item.label }}</span>

              @if (item.iconKey === 'message' && activity.unreadMessages() > 0) {
                <span class="min-w-6 h-6 px-1.5 rounded-full bg-gradient-to-r from-orange-500 to-rose-500 text-white text-[11px] font-bold flex items-center justify-center shadow-sm">
                  {{ activity.unreadMessages() }}
                </span>
              } @else if (item.iconKey === 'visit' && activity.visits().length > 0) {
                <span class="text-[11px] font-bold opacity-60">{{ activity.visits().length }}</span>
              } @else if (item.iconKey === 'favourite' && activity.favourites().length > 0) {
                <span class="text-[11px] font-bold opacity-60">{{ activity.favourites().length }}</span>
              } @else if (item.featureKey && featureBadge(item.featureKey); as stageBadge) {
                <span class="badge border border-base-content badge-xs text-[9px] font-bold"
                      [class.bg-warning]="stageBadge === 'Alpha'"
                      [class.text-warning-content]="stageBadge === 'Alpha'"
                      [class.bg-accent]="stageBadge === 'Beta'"
                      [class.text-accent-content]="stageBadge === 'Beta'">
                  {{ stageBadge }}
                </span>
              }
            </a>
          }

          <button type="button"
                  (click)="drawerOpen.set(false); logout()"
                  class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold border-2 border-transparent hover:bg-error/15 transition-all text-left">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.9" stroke="currentColor" class="size-5 text-rose-500 shrink-0">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5.636 5.636a9 9 0 1 0 12.728 0M12 3v9" />
            </svg>
            <span>Log out</span>
          </button>
        </nav>

        <!-- VIP Members Section -->
        <div class="mt-3 pt-3 border-t-2 border-base-content/10 space-y-2.5">
          <div class="flex items-center gap-2 px-1">
            <span class="w-7 h-7 rounded-full bg-gradient-to-br from-amber-300 to-yellow-500 border border-base-content flex items-center justify-center text-[9px] font-extrabold text-amber-950 shadow-sm shrink-0">
              VIP
            </span>
            <span class="font-extrabold text-sm tracking-tight">VIP Members</span>
          </div>

          <div class="flex flex-col gap-2">
            @for (vip of activity.vipMembers(); track vip.encryptedUserId) {
              <button type="button"
                      (click)="drawerOpen.set(false); activity.openProfile(vip)"
                      class="flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-base-100/70 transition-all text-left group">
                <img [src]="resolveAvatar(vip.avatarUrl, vip.fullName, vip.encryptedUserId)"
                     [alt]="vip.fullName"
                     class="w-10 h-10 rounded-xl object-cover border-2 border-rose-400 shadow-sm shrink-0 group-hover:scale-105 transition-transform" />
                <div class="min-w-0 flex-1">
                  <p class="font-bold text-xs truncate">{{ vip.fullName }}</p>
                  <p class="text-[11px] opacity-70 truncate">Age : {{ vip.age }} · {{ vip.city }}</p>
                </div>
              </button>
            } @empty {
              <p class="text-xs opacity-60 px-1">Loading VIP members...</p>
            }
          </div>
        </div>

        <!-- Account & Safety Shortcuts -->
        <div class="mt-3 pt-3 border-t-2 border-base-content/10 flex flex-wrap gap-1.5 px-1">
          <a routerLink="/profiles/me" (click)="drawerOpen.set(false)" class="badge badge-outline badge-sm hover:bg-accent hover:text-accent-content cursor-pointer">Profile</a>
          <a routerLink="/subscriptions" (click)="drawerOpen.set(false)" class="badge badge-outline badge-sm hover:bg-accent hover:text-accent-content cursor-pointer">Plans</a>
          <a routerLink="/safety" (click)="drawerOpen.set(false)" class="badge badge-outline badge-sm hover:bg-accent hover:text-accent-content cursor-pointer">Safety</a>
        </div>
        }
      </ng-template>

      <!-- Mobile Slide-Over Sidebar Drawer -->
      @if (drawerOpen()) {
        <div class="fixed inset-0 z-50 md:hidden flex" role="dialog" aria-modal="true" aria-label="Navigation Menu">
          <div class="fixed inset-0 bg-black/45 backdrop-blur-[2px]" (click)="drawerOpen.set(false)"></div>
          <aside class="relative w-72 max-w-[85vw] h-full glass-panel rounded-r-3xl border-l-0 p-4 flex flex-col gap-2 overflow-y-auto sleek-scroll z-10">
            <div class="flex items-center justify-between pb-3 mb-1 border-b-2 border-base-content/10">
              <div class="flex items-center gap-2 min-w-0">
                <div class="w-9 h-9 rounded-xl bg-secondary border-2 border-base-content overflow-hidden flex items-center justify-center font-extrabold text-sm text-secondary-content uppercase shrink-0">
                  @if (auth.avatarUrl() && !avatarBroken()) {
                    <img [src]="resolveAvatar(auth.avatarUrl())"
                         [alt]="auth.fullName() || auth.username()"
                         (error)="avatarBroken.set(true)"
                         class="w-full h-full object-cover" />
                  } @else {
                    {{ (auth.fullName() || auth.username() || 'U').slice(0, 1) }}
                  }
                </div>
                <div class="min-w-0">
                  <p class="font-extrabold text-sm truncate">{{ auth.fullName() || auth.username() }}</p>
                  <p class="text-[11px] opacity-65 truncate">&#64;{{ auth.username() }}</p>
                </div>
              </div>
              <button type="button"
                      aria-label="Close menu"
                      (click)="drawerOpen.set(false)"
                      class="btn btn-circle btn-xs bg-base-100 border-2 border-base-content shrink-0">
                ✕
              </button>
            </div>
            <ng-container *ngTemplateOutlet="sidebarInner" />
          </aside>
        </div>
      }

      <!-- Workspace Area (Tablet & Laptop/Desktop) -->
      <div class="flex flex-1 min-h-0 max-w-7xl w-full mx-auto">
        <aside class="hidden md:flex flex-col md:w-56 lg:w-68 shrink-0 md:p-3 lg:p-4 min-h-0">
          <div class="glass-panel rounded-3xl md:p-3 lg:p-4 flex flex-col gap-1 h-full overflow-y-auto sleek-scroll">
            <ng-container *ngTemplateOutlet="sidebarInner" />
          </div>
        </aside>

        <!-- Main Page Content -->
        <main class="app-main-viewport flex-1 p-3 sm:p-4 md:py-4 md:pr-4 md:pl-0 pb-24 md:pb-4 overflow-x-hidden md:overflow-hidden md:flex md:flex-col min-w-0 min-h-0">
          <router-outlet />
        </main>
      </div>

      <!-- Fixed Mobile Bottom Dock (DaisyUI v5 safe — replaces removed .btm-nav) -->
      <nav aria-label="Bottom Navigation"
           class="fixed bottom-0 inset-x-0 md:hidden grid h-16 px-1.5 items-center glass-bottom-nav z-40"
           [class.grid-cols-3]="mobileLinks().length === 3"
           [class.grid-cols-4]="mobileLinks().length === 4"
           [class.grid-cols-5]="mobileLinks().length === 5">
        @for (item of mobileLinks(); track item.route) {
          <a [routerLink]="item.route"
             routerLinkActive="bg-neutral text-neutral-content border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)]"
             [routerLinkActiveOptions]="{ exact: item.route === '/admin' }"
             class="relative flex flex-col items-center justify-center gap-0.5 h-12 rounded-xl text-base-content transition-all mx-0.5">
            <span class="relative">
              @switch (item.iconKey) {
                @case ('home') {
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="m2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
                  </svg>
                }
                @case ('search') {
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                  </svg>
                }
                @case ('message') {
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M8.625 12a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 0 1-2.555-.337A5.972 5.972 0 0 1 5.41 20.97a5.969 5.969 0 0 1-.474-.065 4.48 4.48 0 0 0 .978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25Z" />
                  </svg>
                  @if (activity.unreadMessages() > 0) {
                    <span class="min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center absolute -top-1.5 -right-2.5">
                      {{ activity.unreadMessages() }}
                    </span>
                  }
                }
                @case ('visit') {
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                  </svg>
                }
                @case ('likes') {
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z" />
                  </svg>
                }
                @case ('dashboard') {
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />
                  </svg>
                }
                @case ('map') {
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                    <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
                  </svg>
                }
                @case ('safety') {
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
                  </svg>
                }
                @case ('profile') {
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
                  </svg>
                }
                @case ('features') {
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3 3v1.5M3 21v-6m0 0 2.77-.693a9 9 0 0 1 6.208.682l.108.054a9 9 0 0 0 6.086.71l3.114-.732a48.524 48.524 0 0 1-.005-10.499l-3.11.732a9 9 0 0 1-6.085-.711l-.108-.054a9 9 0 0 0-6.208-.682L3 4.5M3 15V4.5" />
                  </svg>
                }
                @case ('audit') {
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
                  </svg>
                }
                @case ('roles') {
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1 1 21.75 8.25Z" />
                  </svg>
                }
              }
            </span>
            <span class="text-[10px] font-bold leading-none">{{ item.shortLabel }}</span>
          </a>
        }
      </nav>

      <app-member-preview-modal />
      <app-report-modal />
    </div>
  `
})
export class AppShellComponent implements OnInit, OnDestroy {
  readonly auth = inject(AuthStore);
  readonly theme = inject(ThemeService);
  readonly realtime = inject(RealtimeService);
  readonly adminRealtime = inject(AdminRealtimeService);
  readonly activity = inject(MemberActivityService);
  readonly featureFlags = inject(FeatureFlagsService);
  private readonly api = inject(PortalApiService);
  private readonly crypto = inject(CryptoService);
  private readonly router = inject(Router);

  readonly drawerOpen = signal(false);
  readonly permissionsOpen = signal(false);
  readonly moderationOpen = signal(false);
  readonly avatarBroken = signal(false);
  private subs: Subscription[] = [];

  constructor() {
    effect(() => {
      this.auth.avatarUrl();
      this.avatarBroken.set(false);
    });
  }

  readonly navItems: NavLinkItem[] = [
    { label: 'Home', shortLabel: 'Home', route: '/discover', iconKey: 'home' },
    { label: 'Search', shortLabel: 'Search', route: '/search', iconKey: 'search' },
    { label: 'Message', shortLabel: 'Chat', route: '/chat', iconKey: 'message' },
    { label: 'Visit', shortLabel: 'Visit', route: '/visits', iconKey: 'visit' },
    { label: 'Likes', shortLabel: 'Likes', route: '/matches', iconKey: 'likes' },
    { label: 'Favourite', shortLabel: 'Favs', route: '/favourites', iconKey: 'favourite' },
    { label: 'Nearby Map', shortLabel: 'Map', route: '/map', iconKey: 'map', featureKey: 'nearby_map' },
    { label: 'Cams', shortLabel: 'Cams', route: '/cams', iconKey: 'cams', featureKey: 'live_cams' }
  ];

  readonly adminMobileItems: NavLinkItem[] = [
    { label: 'Dashboard', shortLabel: 'Home', route: '/admin', iconKey: 'dashboard' },
    { label: 'Roles & Users', shortLabel: 'Access', route: '/admin/roles', iconKey: 'roles' },
    { label: 'Safety', shortLabel: 'Safety', route: '/admin/safety', iconKey: 'safety' },
    { label: 'Features', shortLabel: 'Flags', route: '/admin/features', iconKey: 'features' },
    { label: 'Audit & Logs', shortLabel: 'Logs', route: '/admin/audit', iconKey: 'audit' }
  ];

  visibleNavItems(): NavLinkItem[] {
    return this.navItems.filter((item) => !item.featureKey || this.featureFlags.isVisible(item.featureKey));
  }

  featureBadge(featureKey: string): string | null {
    const stage = this.featureFlags.stageOf(featureKey);
    if (stage === 'Alpha' || stage === 'Beta') return stage;
    return null;
  }

  ngOnInit(): void {
    this.syncAdminGroups(this.router.url);
    this.subs.push(
      this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => {
        this.syncAdminGroups(e.urlAfterRedirects);
      })
    );

    if (this.auth.isAuthenticated()) {
      this.theme.applyUserTheme(this.auth.username());
      this.featureFlags.refresh();
      this.api.get<UserProfileDto>(ApiEndpoints.profiles.me).subscribe((r) => {
        const session = this.auth.session();
        if (r.success && r.data && session) {
          this.auth.setSession({
            ...session,
            fullName: r.data.fullName,
            avatarUrl: r.data.avatarUrl || ''
          });
        }
      });
      if (this.auth.isModerator()) {
        this.adminRealtime.connect();
      } else {
        this.realtime.connect();
        this.crypto.initializeIdentity(this.auth.publicHandle());
        this.activity.ensureLoaded();
        this.subs.push(
          this.realtime.message$.subscribe(() => this.activity.refreshUnreadCount()),
          this.realtime.read$.subscribe(() => this.activity.refreshUnreadCount())
        );
      }
    }
  }

  private syncAdminGroups(url: string): void {
    if (url.startsWith('/admin/apis') || url.startsWith('/admin/roles')) {
      this.permissionsOpen.set(true);
    }
    if (url.startsWith('/admin/safety') || url.startsWith('/admin/feedback')) {
      this.moderationOpen.set(true);
    }
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  mobileLinks(): NavLinkItem[] {
    return this.auth.isModerator() ? this.adminMobileItems : this.navItems.slice(0, 5);
  }

  resolveAvatar(url?: string, name?: string, seed?: string): string {
    return resolveMemberAvatar(url, name || this.auth.fullName(), seed || this.auth.username());
  }

  logout(): void {
    this.api.post(ApiEndpoints.auth.logout).subscribe({ error: () => { } });
    this.realtime.disconnect();
    this.adminRealtime.disconnect();
    this.crypto.clearSession();
    this.activity.clearMemory(true);
    this.featureFlags.clear();
    this.auth.clear();
    this.theme.applyDefaultTheme();
    this.router.navigateByUrl('/auth/login');
  }
}
