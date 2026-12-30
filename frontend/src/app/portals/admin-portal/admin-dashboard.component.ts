import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import {
  AdminDashboardStatsDto,
  AdminUserAccessDto,
  AuditChainVerificationDto,
  AuditLogDto,
  FeatureFlagDto,
  FeatureStage,
  FeedbackSubmissionDto,
  PortalPermissionRuleDto,
  RoleSummaryDto,
  SafetyReportDto,
  SyncPortalApisResultDto
} from '../../core/models/api.models';
import { AdminRealtimeService } from '../../core/services/admin-realtime.service';
import { FeatureFlagsService } from '../../core/services/feature-flags.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="max-w-7xl mx-auto w-full flex flex-col gap-3 md:h-full md:min-h-0">
      <div class="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 class="text-2xl font-extrabold tracking-tight">{{ sectionTitle() }}</h1>
          <p class="text-xs opacity-70">{{ sectionSubtitle() }}</p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <!-- WebSocket Live Status Pill -->
          <span class="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl border-2 border-base-content text-[11px] font-bold shadow-[2px_2px_0_var(--color-base-content)]"
                [class.bg-success]="adminRealtime.connected()"
                [class.text-success-content]="adminRealtime.connected()"
                [class.bg-warning]="!adminRealtime.connected()"
                [class.text-warning-content]="!adminRealtime.connected()"
                [title]="adminRealtime.connected() ? ('Live WebSocket connected' + (lastUpdatedText() ? ' · Updated ' + lastUpdatedText() : '')) : 'Connecting to Admin WebSocket...'">
            <span class="w-1.5 h-1.5 rounded-full bg-current" [class.animate-pulse]="adminRealtime.connected()"></span>
            <span>{{ adminRealtime.connected() ? 'Live' : (adminRealtime.reconnecting() ? 'Reconnecting' : 'Connecting') }}</span>
          </span>

          <button type="button" class="btn btn-outline btn-sm h-8 min-h-8 rounded-xl shrink-0" [disabled]="loading()" (click)="manualRefresh()">
            {{ loading() ? 'Refreshing...' : '↻ Refresh' }}
          </button>
        </div>
      </div>

      <!-- Clear Error / Offline Banner (never fail silently) -->
      @if (errorMessage()) {
        <div class="alert alert-error border-2 border-base-content shadow-md flex flex-wrap items-center justify-between gap-3">
          <div class="text-sm">
            <div class="font-extrabold">Could not load Admin API (:5151)</div>
            <div class="text-xs opacity-90 mt-0.5">{{ errorMessage() }}</div>
            <div class="text-xs opacity-80 mt-1">
              Ensure <code>FinalDating.Api.Admin</code> is running on <code>http://localhost:5151</code>.
            </div>
          </div>
          <button type="button" class="btn btn-sm bg-base-100 text-base-content border-2 border-base-content" (click)="loadAll()">
            Retry
          </button>
        </div>
      }

      @if (tab() === 'dashboard') {
        <div class="space-y-4 md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 sleek-scroll">
          <!-- Primary KPI Summary Cards -->
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button type="button" (click)="goTo('roles')" class="card p-3 sm:p-4 text-left hover:-translate-y-0.5 transition-transform cursor-pointer min-w-0">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider opacity-65 truncate">Total Users</p>
                  <p class="text-xl sm:text-3xl font-extrabold mt-0.5">{{ stats()?.totalUsers ?? users().length }}</p>
                </div>
                <span class="w-9 h-9 rounded-xl bg-info text-info-content border-2 border-base-content flex items-center justify-center shrink-0">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
                  </svg>
                </span>
              </div>
              <p class="text-[11px] opacity-70 mt-2 truncate">
                +{{ stats()?.newLast7DaysUsers ?? 0 }} new (7d) · {{ stats()?.verifiedUsers ?? 0 }} verified
              </p>
            </button>

            <button type="button" (click)="goTo('roles')" class="card p-3 sm:p-4 text-left hover:-translate-y-0.5 transition-transform cursor-pointer min-w-0">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider opacity-65 truncate">Active Members</p>
                  <p class="text-xl sm:text-3xl font-extrabold mt-0.5">{{ stats()?.activeLast24hUsers ?? '—' }}</p>
                </div>
                <span class="w-9 h-9 rounded-xl bg-success text-success-content border-2 border-base-content flex items-center justify-center shrink-0">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
                  </svg>
                </span>
              </div>
              <p class="text-[11px] opacity-70 mt-2 flex items-center gap-1.5 truncate">
                <span class="w-2 h-2 rounded-full bg-success border border-base-content shrink-0"></span>
                <span>{{ stats()?.activeNowUsers ?? 0 }} active now (15m) · 24h total</span>
              </p>
            </button>

            <div class="card p-3 sm:p-4 text-left min-w-0">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider opacity-65 truncate">Matches &amp; Chat</p>
                  <p class="text-xl sm:text-3xl font-extrabold mt-0.5">{{ stats()?.totalMatches ?? '—' }}</p>
                </div>
                <span class="w-9 h-9 rounded-xl bg-primary text-primary-content border-2 border-base-content flex items-center justify-center shrink-0">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z" />
                  </svg>
                </span>
              </div>
              <p class="text-[11px] opacity-70 mt-2 truncate">
                {{ stats()?.totalMessages ?? 0 }} E2EE messages sent
              </p>
            </div>

            <button type="button" (click)="goTo('safety')" class="card p-3 sm:p-4 text-left hover:-translate-y-0.5 transition-transform cursor-pointer min-w-0">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider opacity-65 truncate">Pending Reports</p>
                  <p class="text-xl sm:text-3xl font-extrabold mt-0.5">
                    {{ stats()?.pendingReports ?? pendingReportsList().length }}
                  </p>
                </div>
                <span class="w-9 h-9 rounded-xl border-2 border-base-content flex items-center justify-center shrink-0"
                      [class.bg-error]="(stats()?.pendingReports ?? pendingReportsList().length) > 0"
                      [class.text-error-content]="(stats()?.pendingReports ?? pendingReportsList().length) > 0"
                      [class.bg-accent]="(stats()?.pendingReports ?? pendingReportsList().length) === 0"
                      [class.text-accent-content]="(stats()?.pendingReports ?? pendingReportsList().length) === 0">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="size-5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
                  </svg>
                </span>
              </div>
              <p class="text-[11px] opacity-70 mt-2 truncate">
                {{ stats()?.totalReports ?? safetyReports().length }} total reports recorded
              </p>
            </button>
          </div>

          <!-- Compact Secondary Status Strip -->
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div class="card p-3.5 space-y-1.5">
              <div class="text-[11px] font-bold uppercase tracking-wider opacity-65">Membership Plans</div>
              <div class="flex flex-wrap gap-1.5 text-[11px] font-bold">
                <span class="badge badge-outline badge-sm">Free {{ stats()?.freeUsers ?? 0 }}</span>
                <span class="badge bg-secondary text-secondary-content border border-base-content badge-sm">Plus {{ stats()?.plusUsers ?? 0 }}</span>
                <span class="badge bg-accent text-accent-content border border-base-content badge-sm">Gold {{ stats()?.goldUsers ?? 0 }}</span>
              </div>
            </div>

            <button type="button" (click)="goTo('feedback')" class="card p-3.5 text-left hover:-translate-y-0.5 transition-transform cursor-pointer space-y-1">
              <div class="text-[11px] font-bold uppercase tracking-wider opacity-65">Feedback Tickets</div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-lg font-extrabold">{{ stats()?.feedbackCount ?? feedbacks().length }}</span>
                <span class="text-[11px] opacity-70">Open →</span>
              </div>
            </button>

            <button type="button" (click)="goTo('features')" class="card p-3.5 text-left hover:-translate-y-0.5 transition-transform cursor-pointer space-y-1.5">
              <div class="text-[11px] font-bold uppercase tracking-wider opacity-65">Feature Rollout</div>
              <div class="flex flex-wrap gap-1 text-[11px] font-bold">
                <span class="badge bg-warning text-warning-content border border-base-content badge-xs">{{ stats()?.alphaFeatures ?? 0 }} Alpha</span>
                <span class="badge bg-accent text-accent-content border border-base-content badge-xs">{{ stats()?.betaFeatures ?? 0 }} Beta</span>
                <span class="badge bg-success text-success-content border border-base-content badge-xs">{{ stats()?.liveFeatures ?? 0 }} Live</span>
              </div>
            </button>

            <button type="button" (click)="goTo('audit')" class="card p-3.5 text-left hover:-translate-y-0.5 transition-transform cursor-pointer space-y-1">
              <div class="text-[11px] font-bold uppercase tracking-wider opacity-65">Audit Hash Chain</div>
              <div class="flex items-center justify-between gap-2">
                <span class="badge badge-xs font-bold border border-base-content"
                      [class.bg-success]="(stats()?.auditChainValid ?? chainStatus()?.isValid) !== false"
                      [class.text-success-content]="(stats()?.auditChainValid ?? chainStatus()?.isValid) !== false"
                      [class.bg-error]="(stats()?.auditChainValid ?? chainStatus()?.isValid) === false"
                      [class.text-error-content]="(stats()?.auditChainValid ?? chainStatus()?.isValid) === false">
                  {{ (stats()?.auditChainValid ?? chainStatus()?.isValid) === false ? 'Tamper!' : 'Verified ✓' }}
                </span>
                <span class="text-[11px] opacity-70 truncate">{{ stats()?.auditBlockCount ?? auditLogs().length }} blk · {{ stats()?.recentErrorCount ?? 0 }} err</span>
              </div>
            </button>
          </div>

          <!-- Balanced 2×2 Equal-Height Summary Grid (no gaps or clipped rows) -->
          <div class="space-y-4">
            <!-- Row 1: Pending Safety Reports + Recent Audit & Error Logs -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
              <!-- Top-Left: Pending Safety Reports -->
              <div class="card p-4 flex flex-col h-full space-y-3">
                <div class="flex items-center justify-between gap-2 shrink-0">
                  <div>
                    <h2 class="font-extrabold text-sm">Pending Safety Reports</h2>
                    <p class="text-[11px] opacity-65">{{ stats()?.totalReports ?? safetyReports().length }} total reports recorded</p>
                  </div>
                  <button type="button" class="btn btn-outline btn-xs rounded-lg shrink-0" (click)="goTo('safety')">Open Queue →</button>
                </div>
                <div class="space-y-2 flex-1 min-h-0 max-h-[15.5rem] overflow-y-auto pr-1 sleek-scroll">
                  @for (r of pendingReportsList().slice(0, 5); track r.encryptedReportId) {
                    <div class="p-2.5 rounded-xl border border-base-content/20 flex items-start justify-between gap-2 text-xs">
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <span class="badge badge-outline badge-xs font-bold">{{ r.category }}</span>
                          <span class="font-bold truncate">{{ r.reportedFullName }}</span>
                        </div>
                        <p class="opacity-80 mt-0.5 line-clamp-1">{{ r.reason }}</p>
                        <p class="text-[10px] opacity-55">Reported by &#64;{{ r.reporterUsername }}</p>
                      </div>
                      <button type="button" class="btn btn-success btn-xs shrink-0" (click)="resolveSafety(r.encryptedReportId, 'Resolved')">
                        Resolve
                      </button>
                    </div>
                  } @empty {
                    <p class="text-xs opacity-65 py-8 text-center">All clear — no pending safety reports 🎉</p>
                  }
                </div>
              </div>

              <!-- Top-Right: Recent Audit & Error Logs -->
              <div class="card p-4 flex flex-col h-full space-y-3">
                <div class="flex items-center justify-between gap-2 shrink-0">
                  <div>
                    <h2 class="font-extrabold text-sm">Recent Audit &amp; Error Logs</h2>
                    <p class="text-[11px] opacity-65">{{ stats()?.auditBlockCount ?? auditLogs().length }} blocks · {{ stats()?.recentErrorCount ?? 0 }} errors/security (24h)</p>
                  </div>
                  <button type="button" class="btn btn-outline btn-xs rounded-lg shrink-0" (click)="goTo('audit')">View All →</button>
                </div>
                <div class="space-y-2 flex-1 min-h-0 max-h-[15.5rem] overflow-y-auto pr-1 sleek-scroll">
                  @for (log of auditLogs().slice(0, 3); track log.id) {
                    <div class="p-2.5 rounded-xl border border-base-content/20 text-xs">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="font-mono text-[10px] font-bold opacity-60">#{{ log.id }}</span>
                        <span class="badge badge-xs font-bold border border-base-content"
                              [class.bg-error]="log.level === 'Error' || log.level === 'Security'"
                              [class.text-error-content]="log.level === 'Error' || log.level === 'Security'"
                              [class.bg-warning]="log.level === 'Warning'"
                              [class.text-warning-content]="log.level === 'Warning'"
                              [class.badge-outline]="log.level === 'Info'">
                          {{ log.level }}
                        </span>
                        <span class="font-mono text-[10px] font-bold">&#64;{{ log.username }}</span>
                        <span class="font-mono text-[10px] opacity-55">{{ log.ipAddress }}</span>
                      </div>
                      <p class="text-[11px] opacity-80 mt-0.5 line-clamp-1">{{ log.message }}</p>
                    </div>
                  } @empty {
                    <p class="text-xs opacity-65 py-8 text-center">No recent log blocks recorded.</p>
                  }
                </div>
              </div>
            </div>

            <!-- Row 2: Alpha / Beta Features + Quick Admin Shortcuts -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
              <!-- Bottom-Left: Feature Rollout -->
              <div class="card p-4 flex flex-col h-full space-y-2.5">
                <div class="flex items-center justify-between gap-2 shrink-0">
                  <h2 class="font-extrabold text-sm">Alpha / Beta Features</h2>
                  <button type="button" class="btn btn-outline btn-xs rounded-lg shrink-0" (click)="goTo('features')">Manage →</button>
                </div>
                <div class="space-y-2 flex-1 flex flex-col justify-center">
                  @for (f of features(); track f.key) {
                    <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-base-content/15 text-xs">
                      <div class="min-w-0">
                        <p class="font-bold truncate">{{ f.name }}</p>
                        <p class="font-mono text-[10px] opacity-55 truncate">{{ f.key }}</p>
                      </div>
                      <span class="badge badge-xs font-bold border border-base-content shrink-0"
                            [class.bg-success]="f.stage === 'Live'"
                            [class.text-success-content]="f.stage === 'Live'"
                            [class.bg-accent]="f.stage === 'Beta'"
                            [class.text-accent-content]="f.stage === 'Beta'"
                            [class.bg-warning]="f.stage === 'Alpha'"
                            [class.text-warning-content]="f.stage === 'Alpha'"
                            [class.badge-outline]="f.stage === 'Disabled'">
                        {{ f.stage }}
                      </span>
                    </div>
                  } @empty {
                    <p class="text-xs opacity-65 py-2 text-center">No feature flags loaded.</p>
                  }
                </div>
              </div>

              <!-- Bottom-Right: Platform Access & Moderation Queues -->
              <div class="card p-4 flex flex-col h-full space-y-2.5">
                <div class="flex items-center justify-between gap-2 shrink-0">
                  <h2 class="font-extrabold text-sm">Platform Access &amp; Queues</h2>
                  <span class="text-[11px] opacity-65 font-semibold">Admin (:5151)</span>
                </div>
                <div class="grid grid-cols-2 gap-2 flex-1">
                  <button type="button" (click)="goTo('apis')"
                          class="p-2.5 rounded-xl border border-base-content/15 hover:bg-base-100/70 transition-colors text-left flex flex-col justify-between">
                    <span class="text-[10px] font-bold uppercase tracking-wider opacity-60">Portal APIs</span>
                    <span class="text-base font-extrabold mt-0.5">{{ apiRules().length }} <span class="text-[11px] font-semibold opacity-65">rules →</span></span>
                  </button>
                  <button type="button" (click)="goTo('roles')"
                          class="p-2.5 rounded-xl border border-base-content/15 hover:bg-base-100/70 transition-colors text-left flex flex-col justify-between">
                    <span class="text-[10px] font-bold uppercase tracking-wider opacity-60">Roles &amp; Users</span>
                    <span class="text-base font-extrabold mt-0.5">{{ roles().length }} <span class="text-[11px] font-semibold opacity-65">roles →</span></span>
                  </button>
                  <button type="button" (click)="goTo('features')"
                          class="p-2.5 rounded-xl border border-base-content/15 hover:bg-base-100/70 transition-colors text-left flex flex-col justify-between">
                    <span class="text-[10px] font-bold uppercase tracking-wider opacity-60">Features</span>
                    <span class="text-base font-extrabold mt-0.5">{{ features().length }} <span class="text-[11px] font-semibold opacity-65">flags →</span></span>
                  </button>
                  <button type="button" (click)="goTo('feedback')"
                          class="p-2.5 rounded-xl border border-base-content/15 hover:bg-base-100/70 transition-colors text-left flex flex-col justify-between">
                    <span class="text-[10px] font-bold uppercase tracking-wider opacity-60">Feedback</span>
                    <span class="text-base font-extrabold mt-0.5">{{ stats()?.feedbackCount ?? feedbacks().length }} <span class="text-[11px] font-semibold opacity-65">tickets →</span></span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      }

      @if (tab() === 'apis') {
        <div class="flex flex-col gap-3 md:flex-1 md:min-h-0">
          <!-- Action Toolbar: + Add New API, Sync Controllers, Developer Guide -->
          <div class="card p-3.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div class="text-xs opacity-75">
              Showing <b>{{ apiRules().length }}</b> registered API permission rule(s) across Website, App &amp; Admin portals.
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" class="btn btn-outline btn-sm rounded-xl" (click)="showDevGuide.set(!showDevGuide())">
                {{ showDevGuide() ? 'Hide Guide' : 'Developer Guide' }}
              </button>
              <button type="button" class="btn btn-outline btn-sm rounded-xl" [disabled]="syncingApis()" (click)="syncPortalApis()">
                {{ syncingApis() ? 'Syncing...' : '↻ Sync Controllers' }}
              </button>
              <button type="button" class="btn btn-primary btn-sm rounded-xl" (click)="showAddApiForm.set(!showAddApiForm())">
                {{ showAddApiForm() ? '✕ Close' : '+ Add New API' }}
              </button>
            </div>
          </div>

          <!-- + Add New API Rule Form -->
          @if (showAddApiForm()) {
            <div class="card p-4 space-y-3 border-2 border-base-content">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 class="font-extrabold text-base">Register New Portal API Rule</h2>
                  <p class="text-xs opacity-70">Matches <code>[RequireApiPermission("&lt;permission&gt;")]</code> on your C# Controller method.</p>
                </div>
              </div>

              <form class="space-y-3" (ngSubmit)="createPortalApi()">
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div>
                    <label class="text-[11px] font-bold uppercase opacity-70">Module Code *</label>
                    <input class="input input-sm w-full mt-0.5" [(ngModel)]="newApiRule.moduleCode" name="apiModule"
                           placeholder="e.g. events" required />
                  </div>
                  <div>
                    <label class="text-[11px] font-bold uppercase opacity-70">Permission Code *</label>
                    <input class="input input-sm w-full mt-0.5 font-mono" [(ngModel)]="newApiRule.permissionCode" name="apiPerm"
                           placeholder="e.g. events.view" required />
                  </div>
                  <div>
                    <label class="text-[11px] font-bold uppercase opacity-70">Controller Name</label>
                    <input class="input input-sm w-full mt-0.5 font-mono" [(ngModel)]="newApiRule.controllerName" name="apiController"
                           placeholder="e.g. EventsController" />
                  </div>
                  <div>
                    <label class="text-[11px] font-bold uppercase opacity-70">Route(s)</label>
                    <input class="input input-sm w-full mt-0.5 font-mono" [(ngModel)]="newApiRule.routesSummary" name="apiRoutes"
                           placeholder="GET /api/events" />
                  </div>
                </div>

                <div>
                  <label class="text-[11px] font-bold uppercase opacity-70">Description</label>
                  <input class="input input-sm w-full mt-0.5" [(ngModel)]="newApiRule.description" name="apiDesc"
                         placeholder="What does this API allow users or admins to do?" />
                </div>

                <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div class="flex flex-wrap items-center gap-4 text-xs font-semibold">
                    <span class="text-[11px] uppercase font-bold opacity-65">Allow Portals:</span>
                    <label class="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" class="checkbox checkbox-xs checkbox-primary" [(ngModel)]="newApiRule.websiteAllowed" name="apiWeb" />
                      <span>Website (:5150)</span>
                    </label>
                    <label class="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" class="checkbox checkbox-xs checkbox-primary" [(ngModel)]="newApiRule.appAllowed" name="apiApp" />
                      <span>App (:5152)</span>
                    </label>
                    <label class="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" class="checkbox checkbox-xs checkbox-primary" [(ngModel)]="newApiRule.adminAllowed" name="apiAdm" />
                      <span>Admin (:5151)</span>
                    </label>
                  </div>

                  <div class="flex flex-wrap items-center gap-3 text-xs font-semibold">
                    <span class="text-[11px] uppercase font-bold opacity-65">Grant Roles:</span>
                    @for (r of roles(); track r.roleName) {
                      <label class="flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" class="checkbox checkbox-xs checkbox-secondary"
                               [checked]="newApiRule.grantRoles.includes(r.roleName)"
                               (change)="toggleNewApiRole(r.roleName)" />
                        <span>{{ r.roleName }}</span>
                      </label>
                    }
                    <button type="submit" class="btn btn-primary btn-sm rounded-xl">+ Save API Rule</button>
                  </div>
                </div>
              </form>
            </div>
          }

          <!-- Proper Developer Architecture Guide -->
          @if (showDevGuide()) {
            <div class="card p-4 space-y-2.5 text-xs">
              <div class="flex items-center justify-between gap-2">
                <h2 class="font-extrabold text-sm">How Future Developers Should Add a New API Module &amp; Controller</h2>
                <button type="button" class="btn btn-ghost btn-xs" (click)="copyControllerTemplate()">Copy Template</button>
              </div>
              <ol class="list-decimal pl-5 space-y-1 opacity-85">
                <li><b>DTO &amp; Route Constant</b>: Add records to <code>api/Core/FinalDating.Core/DTOs/AllDtos.cs</code> and route constants to <code>api/Core/FinalDating.Core/ApiClient/ApiEndpoints.cs</code>.</li>
                <li><b>Module Folder</b>: Create <code>api/Modules/FinalDating.Module.&lt;Name&gt;/</code> with <code>Services/&lt;Name&gt;Service.cs</code> (inherit <code>FeatureServiceBase</code>), <code>Controllers/&lt;Name&gt;Controller.cs</code> (inherit <code>EnvelopeControllerBase</code>), and <code>&lt;Name&gt;Module.cs</code> (implement <code>IApiModule</code>).</li>
                <li><b>Annotate Endpoints</b>: Add <code>[Authorize]</code>, <code>[Route(ApiEndpoints.&lt;Name&gt;.Base)]</code>, and <code>[RequireApiPermission("module.action")]</code> on every action method.</li>
                <li><b>Register Portal Host</b>: Add project reference + <code>.AddFeatureModule&lt;&lt;Name&gt;Module&gt;(registry, mvc)</code> in <code>FinalDating.Api.Website/Program.cs</code> (and/or Admin/App).</li>
                <li><b>Auto-Sync</b>: On startup or click <b>↻ Sync Controllers</b> above, controller names, routes, and permissions sync automatically here — or add via <b>+ Add New API</b> first.</li>
              </ol>
              <pre class="p-3 rounded-xl bg-base-200/80 border border-base-content/20 font-mono text-[11px] overflow-x-auto sleek-scroll">{{ controllerTemplate }}</pre>
            </div>
          }

          <!-- Portal API Matrix Table -->
          <div class="card p-3 sm:p-4 overflow-auto md:flex-1 md:min-h-0 sleek-scroll">
            @if (loading() && apiRules().length === 0) {
              <div class="flex items-center justify-center gap-2 py-10 opacity-70 text-sm">
                <span class="loading loading-spinner loading-md"></span>
                Loading Portal API access matrix...
              </div>
            } @else {
              <table class="table table-sm w-full min-w-[700px] align-middle">
                <thead class="sticky top-0 z-10 bg-base-100/95 backdrop-blur-sm">
                  <tr>
                    <th>Module</th>
                    <th>Controller &amp; Route</th>
                    <th>Permission</th>
                    <th>Description</th>
                    <th class="text-center">Website (:5150)</th>
                    <th class="text-center">App (:5152)</th>
                    <th class="text-center">Admin (:5151)</th>
                  </tr>
                </thead>
                <tbody>
                  @for (rule of apiRules(); track rule.permissionCode) {
                    <tr>
                      <td>
                        <span class="badge badge-outline badge-xs font-bold uppercase">{{ rule.moduleCode }}</span>
                      </td>
                      <td class="max-w-[230px]">
                        <div class="font-mono text-xs font-bold truncate">{{ rule.controllerName || 'Manual Rule' }}</div>
                        @if (rule.routesSummary) {
                          <div class="font-mono text-[10px] opacity-65 truncate" [title]="rule.routesSummary">
                            {{ rule.routesSummary }}
                          </div>
                        }
                      </td>
                      <td class="font-mono text-xs font-semibold">{{ rule.permissionCode }}</td>
                      <td class="text-xs opacity-85">{{ rule.description }}</td>
                      <td class="text-center">
                        <input type="checkbox" class="toggle toggle-xs toggle-primary"
                               [checked]="rule.websiteAllowed"
                               (change)="togglePortal(rule.permissionCode, 'Website', !rule.websiteAllowed)" />
                      </td>
                      <td class="text-center">
                        <input type="checkbox" class="toggle toggle-xs toggle-primary"
                               [checked]="rule.appAllowed"
                               (change)="togglePortal(rule.permissionCode, 'App', !rule.appAllowed)" />
                      </td>
                      <td class="text-center">
                        <input type="checkbox" class="toggle toggle-xs toggle-primary"
                               [checked]="rule.adminAllowed"
                               [disabled]="rule.permissionCode === 'admin.permissions'"
                               (change)="togglePortal(rule.permissionCode, 'Admin', !rule.adminAllowed)" />
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="7" class="text-center py-8 text-sm opacity-65">
                        No API permission rules loaded yet.
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>
        </div>
      }

      @if (tab() === 'roles') {
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch md:flex-1 md:min-h-0">
          <!-- Left: Create Role + Select Role -->
          <div class="lg:col-span-5 flex flex-col gap-3 md:min-h-0">
            <div class="card p-4 space-y-3 shrink-0">
              <h2 class="font-extrabold text-base">Create New Role</h2>
              <form class="flex gap-2" (ngSubmit)="createRole()">
                <input class="input input-sm flex-1" [(ngModel)]="newRoleName" name="newRoleName" placeholder="e.g. Support, Analyst..." />
                <button type="submit" class="btn btn-primary btn-sm">Create</button>
              </form>
            </div>

            <div class="card p-4 space-y-2.5 md:flex-1 md:min-h-0 overflow-y-auto sleek-scroll">
              <div class="flex items-center justify-between">
                <h2 class="font-extrabold text-base">Roles</h2>
                <span class="badge badge-outline badge-sm">{{ roles().length }}</span>
              </div>
              @for (role of roles(); track role.roleName) {
                <button type="button"
                        (click)="selectedRoleName.set(role.roleName)"
                        class="w-full text-left p-3 rounded-xl border-2 transition-all flex items-center justify-between gap-2"
                        [class.bg-accent]="selectedRoleName() === role.roleName"
                        [class.text-accent-content]="selectedRoleName() === role.roleName"
                        [class.border-base-content]="selectedRoleName() === role.roleName"
                        [class.border-base-content/20]="selectedRoleName() !== role.roleName"
                        [class.hover:bg-base-100/70]="selectedRoleName() !== role.roleName">
                  <span class="font-bold text-sm">{{ role.roleName }}</span>
                  <span class="badge badge-outline badge-xs">{{ role.permissions.length }} APIs</span>
                </button>
              } @empty {
                <p class="text-xs opacity-65">No roles found.</p>
              }
            </div>
          </div>

          <!-- Right: Interactive Role Permissions Matrix -->
          <div class="lg:col-span-7 flex flex-col gap-3 md:min-h-0">
            <div class="card p-4 space-y-3 shrink-0">
              @if (activeRole(); as role) {
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 class="font-extrabold text-base">Permissions for {{ role.roleName }}</h2>
                    <p class="text-xs opacity-70">Toggle API permissions live for this role</p>
                  </div>
                  <span class="badge badge-outline badge-sm">{{ role.permissions.length }} enabled</span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1 sleek-scroll">
                  @for (rule of apiRules(); track rule.permissionCode) {
                    <label class="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-base-content/20 cursor-pointer hover:bg-base-100/60">
                      <div class="min-w-0">
                        <div class="font-mono text-xs font-semibold truncate">{{ rule.permissionCode }}</div>
                        <div class="text-[11px] opacity-65 truncate">{{ rule.description }}</div>
                      </div>
                      <input type="checkbox" class="toggle toggle-xs toggle-primary shrink-0"
                             [checked]="role.permissions.includes(rule.permissionCode)"
                             [disabled]="role.roleName === 'Admin' && rule.permissionCode === 'admin.permissions'"
                             (change)="toggleRolePermission(role.roleName, rule.permissionCode, !role.permissions.includes(rule.permissionCode))" />
                    </label>
                  }
                </div>
              } @else {
                <p class="text-sm opacity-65 py-4">Select a role to manage its permissions.</p>
              }
            </div>

            <!-- Users & Role Assignment (internal scroll to fit screen) -->
            <div class="card p-4 flex flex-col md:flex-1 md:min-h-0 overflow-hidden max-h-[26rem] md:max-h-none">
              <div class="flex items-center justify-between pb-3 shrink-0 border-b border-base-content/10">
                <h2 class="font-extrabold text-base">Users &amp; Role Assignment</h2>
                <span class="badge badge-outline badge-sm">{{ users().length }}</span>
              </div>
              <div class="space-y-2.5 pt-3 overflow-y-auto pr-1 flex-1 sleek-scroll">
                @for (u of users(); track u.encryptedUserId) {
                  <div class="border border-base-content/20 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="font-bold text-sm truncate">{{ u.fullName }} (&#64;{{ u.username }})</div>
                      <div class="text-xs opacity-70 truncate">{{ u.email || 'No email' }} · Roles: {{ u.roles.join(', ') || 'None' }}</div>
                    </div>
                    <div class="flex flex-wrap gap-1.5 shrink-0">
                      @for (r of roles(); track r.roleName) {
                        <button type="button" class="btn btn-xs"
                                [class.btn-primary]="u.roles.includes(r.roleName)"
                                [class.btn-outline]="!u.roles.includes(r.roleName)"
                                (click)="toggleUserRole(u, r.roleName)">
                          {{ r.roleName }}
                        </button>
                      }
                    </div>
                  </div>
                } @empty {
                  <p class="text-xs opacity-65">No users found.</p>
                }
              </div>
            </div>
          </div>
        </div>
      }

      @if (tab() === 'safety') {
        <div class="card p-3 sm:p-4 overflow-auto md:flex-1 md:min-h-0 sleek-scroll">
          <table class="table table-sm w-full min-w-[600px]">
            <thead class="sticky top-0 z-10 bg-base-100/95 backdrop-blur-sm">
              <tr>
                <th>Reporter</th>
                <th>Reported</th>
                <th>Category</th>
                <th>Issue / Description</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              @for (r of safetyReports(); track r.encryptedReportId) {
                <tr>
                  <td>&#64;{{ r.reporterUsername }}</td>
                  <td>{{ r.reportedFullName }}</td>
                  <td><span class="badge badge-outline badge-xs">{{ r.category }}</span></td>
                  <td class="max-w-md">
                    <div class="text-xs font-semibold">{{ r.reason }}</div>
                    @if (r.details) {
                      <div class="text-[11px] opacity-70 mt-0.5">{{ r.details }}</div>
                    }
                  </td>
                  <td><span class="badge badge-sm">{{ r.status }}</span></td>
                  <td class="flex gap-1">
                    @if (r.status === 'Pending') {
                      <button type="button" class="btn btn-success btn-xs" (click)="resolveSafety(r.encryptedReportId, 'Resolved')">Resolve</button>
                      <button type="button" class="btn btn-ghost btn-xs" (click)="resolveSafety(r.encryptedReportId, 'Dismissed')">Dismiss</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="text-center py-6 opacity-65 text-sm">No safety reports yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      }

      @if (tab() === 'feedback') {
        <div class="card p-3 sm:p-4 overflow-auto md:flex-1 md:min-h-0 sleek-scroll">
          <table class="table table-sm w-full min-w-[540px]">
            <thead class="sticky top-0 z-10 bg-base-100/95 backdrop-blur-sm"><tr><th>User</th><th>Category</th><th>Description</th><th>Attachments</th><th>Status</th></tr></thead>
            <tbody>
              @for (f of feedbacks(); track f.encryptedFeedbackId) {
                <tr>
                  <td>&#64;{{ f.username }}</td>
                  <td><span class="badge badge-outline badge-xs">{{ f.category }}</span></td>
                  <td class="max-w-md">{{ f.description }}</td>
                  <td>{{ f.imageCount }} img, {{ f.hasVideo ? '1 video' : 'no video' }}</td>
                  <td><span class="badge badge-sm">{{ f.status }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="text-center py-6 opacity-65 text-sm">No feedback submissions yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      }

      @if (tab() === 'features') {
        <div class="flex flex-col gap-4 md:flex-1 md:min-h-0">
          <!-- Create New Alpha/Beta Feature Flag -->
          <div class="card p-4 space-y-3 shrink-0">
            <div>
              <h2 class="font-extrabold text-base">Register New Feature (Alpha → Beta → Live)</h2>
              <p class="text-xs opacity-70">
                <b>Alpha</b> = Admin/Moderator preview only · <b>Beta</b> = Approved for all users (labeled BETA) · <b>Live</b> = Released to everyone.
              </p>
            </div>
            <form class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end" (ngSubmit)="createFeature()">
              <input class="input input-sm" [(ngModel)]="newFeature.key" name="fKey" placeholder="key (e.g. voice_notes)" required />
              <input class="input input-sm" [(ngModel)]="newFeature.name" name="fName" placeholder="Feature name" required />
              <input class="input input-sm lg:col-span-2" [(ngModel)]="newFeature.description" name="fDesc" placeholder="Short description..." />
              <div class="flex gap-2">
                <select class="select select-sm flex-1" [(ngModel)]="newFeature.stage" name="fStage">
                  <option value="Alpha">Alpha</option>
                  <option value="Beta">Beta</option>
                  <option value="Live">Live</option>
                  <option value="Disabled">Disabled</option>
                </select>
                <button type="submit" class="btn btn-primary btn-sm">+ Add</button>
              </div>
            </form>
          </div>

          <!-- Feature Rollout Cards -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 content-start md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 sleek-scroll">
            @for (f of features(); track f.key) {
              <div class="card p-5 space-y-3">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="flex items-center gap-2 flex-wrap">
                      <h3 class="font-extrabold text-base">{{ f.name }}</h3>
                      <span class="badge badge-sm font-bold border border-base-content"
                            [class.bg-success]="f.stage === 'Live'"
                            [class.text-success-content]="f.stage === 'Live'"
                            [class.bg-accent]="f.stage === 'Beta'"
                            [class.text-accent-content]="f.stage === 'Beta'"
                            [class.bg-warning]="f.stage === 'Alpha'"
                            [class.text-warning-content]="f.stage === 'Alpha'"
                            [class.badge-outline]="f.stage === 'Disabled'">
                        {{ f.stage }}
                      </span>
                    </div>
                    <p class="font-mono text-[11px] opacity-60 mt-0.5">{{ f.key }}</p>
                  </div>
                  @if (f.key === 'nearby_map' && f.stage !== 'Disabled') {
                    <a routerLink="/map" class="btn btn-xs btn-outline rounded-lg">Open Map →</a>
                  }
                </div>

                <p class="text-xs opacity-80">{{ f.description }}</p>

                <div class="flex flex-wrap gap-1.5 pt-2 border-t border-base-content/10">
                  <button type="button" class="btn btn-xs"
                          [class.btn-outline]="f.stage !== 'Disabled'"
                          [class.btn-neutral]="f.stage === 'Disabled'"
                          (click)="setFeatureStage(f.key, 'Disabled')">
                    Disable
                  </button>
                  <button type="button" class="btn btn-xs"
                          [class.btn-warning]="f.stage === 'Alpha'"
                          [class.btn-outline]="f.stage !== 'Alpha'"
                          (click)="setFeatureStage(f.key, 'Alpha')">
                    Set Alpha
                  </button>
                  <button type="button" class="btn btn-xs"
                          [class.btn-accent]="f.stage === 'Beta'"
                          [class.btn-outline]="f.stage !== 'Beta'"
                          (click)="setFeatureStage(f.key, 'Beta')">
                    ✓ Approve Beta
                  </button>
                  <button type="button" class="btn btn-xs"
                          [class.btn-success]="f.stage === 'Live'"
                          [class.btn-outline]="f.stage !== 'Live'"
                          (click)="setFeatureStage(f.key, 'Live')">
                    🚀 Launch Live
                  </button>
                </div>

                <p class="text-[10px] opacity-55">
                  Updated by {{ f.updatedBy || 'system' }}
                </p>
              </div>
            } @empty {
              <div class="card p-8 text-center col-span-full opacity-65 text-sm">
                No feature flags found.
              </div>
            }
          </div>
        </div>
      }

      @if (tab() === 'audit') {
        <div class="flex flex-col gap-3 md:flex-1 md:min-h-0">
          <!-- Blockchain Hash-Chain Verification Status -->
          <div class="card p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0">
            <div class="flex items-center gap-3 min-w-0">
              <span class="w-10 h-10 rounded-xl border-2 border-base-content flex items-center justify-center font-extrabold shrink-0"
                    [class.bg-success]="chainStatus()?.isValid !== false"
                    [class.text-success-content]="chainStatus()?.isValid !== false"
                    [class.bg-error]="chainStatus()?.isValid === false"
                    [class.text-error-content]="chainStatus()?.isValid === false">
                {{ chainStatus()?.isValid === false ? '!' : '✓' }}
              </span>
              <div class="min-w-0">
                <div class="font-extrabold text-sm">
                  @if (chainStatus(); as st) {
                    {{ st.isValid ? 'Hash Chain Verified (Immutable)' : 'Tamper Detected in Audit Chain!' }}
                  } @else {
                    SHA-256 Hash-Chained Audit &amp; Error Log
                  }
                </div>
                <p class="text-xs opacity-70 break-words">
                  @if (chainStatus(); as st) {
                    @if (st.isValid) {
                      {{ st.totalBlocks }} block(s) verified · Latest hash: <span class="font-mono">{{ st.latestHash.slice(0, 14) }}…</span>
                    } @else {
                      {{ st.brokenReason }}
                    }
                  } @else {
                    Click Verify Chain to cryptographically validate every log block.
                  }
                </p>
              </div>
            </div>
            <button type="button" class="btn btn-primary btn-sm rounded-xl shrink-0 self-start sm:self-center" (click)="verifyAuditChain()">
              ⛓ Verify Chain
            </button>
          </div>

          <!-- Filters -->
          <div class="card p-3 shrink-0">
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-center">
              <input class="input input-sm lg:col-span-2" [(ngModel)]="auditSearch"
                     placeholder="Search user, IP address, path, message, ref ID..."
                     (keydown.enter)="loadAuditLogs()" />
              <select class="select select-sm" [(ngModel)]="auditLevel" (change)="loadAuditLogs()">
                <option value="All">All Levels</option>
                <option value="Error">Error</option>
                <option value="Security">Security</option>
                <option value="Warning">Warning</option>
                <option value="Info">Info</option>
              </select>
              <select class="select select-sm" [(ngModel)]="auditSource" (change)="loadAuditLogs()">
                <option value="All">All Sources</option>
                <option value="Frontend">Frontend</option>
                <option value="Website">Website</option>
                <option value="Admin">Admin</option>
                <option value="App">App</option>
              </select>
              <button type="button" class="btn btn-outline btn-sm" (click)="loadAuditLogs()">Apply Filter</button>
            </div>
          </div>

          <!-- Scrollable Audit & Error Logs Table -->
          <div class="card p-3 sm:p-4 overflow-auto md:flex-1 md:min-h-0 max-h-[65vh] md:max-h-none sleek-scroll">
            <table class="table table-xs w-full min-w-[680px] align-top">
              <thead class="sticky top-0 z-10 bg-base-100/95 backdrop-blur-sm">
                <tr>
                  <th class="whitespace-nowrap">Block / Hash</th>
                  <th class="whitespace-nowrap">Time</th>
                  <th class="whitespace-nowrap">Level / Source</th>
                  <th class="whitespace-nowrap">User / IP</th>
                  <th>Path / Route</th>
                  <th>Message &amp; Ref ID</th>
                </tr>
              </thead>
              <tbody>
                @for (log of auditLogs(); track log.id) {
                  <tr>
                    <td class="whitespace-nowrap" [title]="'Prev: ' + log.previousHash + ' → Hash: ' + log.entryHash">
                      <div class="font-mono font-bold text-xs">#{{ log.id }}</div>
                      <div class="text-[10px] font-mono opacity-60">{{ log.previousHash.slice(0, 5) }}→{{ log.entryHash.slice(0, 6) }}</div>
                    </td>
                    <td class="text-[11px] whitespace-nowrap opacity-80 leading-tight">
                      {{ formatLogTime(log.timestampUtc) }}
                    </td>
                    <td class="whitespace-nowrap">
                      <span class="badge badge-xs font-bold border border-base-content"
                            [class.bg-error]="log.level === 'Error' || log.level === 'Security'"
                            [class.text-error-content]="log.level === 'Error' || log.level === 'Security'"
                            [class.bg-warning]="log.level === 'Warning'"
                            [class.text-warning-content]="log.level === 'Warning'"
                            [class.badge-outline]="log.level === 'Info'">
                        {{ log.level }}
                      </span>
                      <div class="text-[10px] font-semibold opacity-70 mt-0.5">{{ log.source }}</div>
                    </td>
                    <td class="whitespace-nowrap">
                      <div class="text-xs font-mono font-bold">&#64;{{ log.username }}</div>
                      <div class="text-[10px] font-mono opacity-65">{{ log.ipAddress }}</div>
                    </td>
                    <td class="text-[11px] font-mono break-all min-w-[140px]" [title]="(log.method ? log.method + ' ' : '') + (log.path || '')">
                      @if (log.method) {
                        <span class="font-bold opacity-75">{{ log.method }}</span>
                      }
                      <div>{{ log.path || '—' }}</div>
                    </td>
                    <td class="text-xs min-w-[220px] whitespace-normal break-words">
                      <div class="font-medium leading-snug">{{ log.message }}</div>
                      @if (log.correlationId) {
                        <div class="text-[10px] font-mono opacity-60 break-all mt-0.5">Ref: {{ log.correlationId }}</div>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="text-center py-8 text-sm opacity-65">
                      No audit/error logs matching current filters.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }
    </div>
  `
})
export class AdminDashboardComponent implements OnInit, OnDestroy {
  readonly adminRealtime = inject(AdminRealtimeService);
  private readonly api = inject(PortalApiService);
  private readonly toast = inject(ToastService);
  private readonly featureFlags = inject(FeatureFlagsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private routeSub?: Subscription;
  private socketSub?: Subscription;

  readonly tab = signal<'dashboard' | 'apis' | 'roles' | 'safety' | 'feedback' | 'features' | 'audit'>('dashboard');
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly lastUpdatedText = signal<string>('');
  readonly showAddApiForm = signal(false);
  readonly showDevGuide = signal(false);
  readonly syncingApis = signal(false);

  private prevStats: AdminDashboardStatsDto | null = null;

  newApiRule = {
    moduleCode: '',
    permissionCode: '',
    controllerName: '',
    routesSummary: '',
    description: '',
    websiteAllowed: true,
    appAllowed: true,
    adminAllowed: false,
    grantRoles: ['Admin', 'Member'] as string[]
  };

  readonly controllerTemplate = `[Authorize]
[Route("api/events")] // Define constant in ApiEndpoints.cs
public sealed class EventsController(EventsService service) : EnvelopeControllerBase
{
    [HttpGet]
    [RequireApiPermission("events.view")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<EventDto>>>> GetAll()
        => Envelope(await service.GetAllAsync());
}`;

  readonly stats = signal<AdminDashboardStatsDto | null>(null);
  readonly apiRules = signal<PortalPermissionRuleDto[]>([]);
  readonly roles = signal<RoleSummaryDto[]>([]);
  readonly selectedRoleName = signal<string>('');
  readonly users = signal<AdminUserAccessDto[]>([]);
  readonly safetyReports = signal<SafetyReportDto[]>([]);
  readonly feedbacks = signal<FeedbackSubmissionDto[]>([]);
  readonly features = signal<FeatureFlagDto[]>([]);
  readonly auditLogs = signal<AuditLogDto[]>([]);
  readonly chainStatus = signal<AuditChainVerificationDto | null>(null);

  newRoleName = '';
  auditLevel = 'All';
  auditSource = 'All';
  auditSearch = '';
  newFeature: { key: string; name: string; description: string; stage: FeatureStage } = {
    key: '', name: '', description: '', stage: 'Alpha'
  };

  ngOnInit(): void {
    this.routeSub = this.route.data.subscribe((data) => {
      const nextTab = (data['tab'] as 'dashboard' | 'apis' | 'roles' | 'safety' | 'feedback' | 'features' | 'audit') || 'dashboard';
      this.tab.set(nextTab);
      if (nextTab === 'audit') {
        this.loadAuditLogs();
      }
    });

    this.loadAll(false);
    this.adminRealtime.connect();
    this.socketSub = this.adminRealtime.dataChanged$.subscribe((ev) => {
      this.errorMessage.set('');
      this.stats.set(ev.stats);
      this.markUpdated();
      this.notifyNewActivity(ev.stats);
      if (ev.changedScopes?.length) {
        this.refreshScopes(ev.changedScopes);
      }
    });
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
    this.socketSub?.unsubscribe();
  }

  manualRefresh(): void {
    this.loadAll(false);
  }

  private refreshScopes(scopes: string[]): void {
    const set = new Set(scopes);
    const active = this.tab();
    if (set.has('safety') && (active === 'dashboard' || active === 'safety')) {
      this.api.get<SafetyReportDto[]>(ApiEndpoints.safety.adminQueue, undefined, 'admin').subscribe((r) => r.success && r.data && this.safetyReports.set(r.data));
    }
    if (set.has('feedback') && active === 'feedback') {
      this.api.get<FeedbackSubmissionDto[]>(ApiEndpoints.feedback.adminList, undefined, 'admin').subscribe((r) => r.success && r.data && this.feedbacks.set(r.data));
    }
    if (set.has('features') && (active === 'dashboard' || active === 'features')) {
      this.api.get<FeatureFlagDto[]>(ApiEndpoints.admin.features, undefined, 'admin').subscribe((r) => r.success && r.data && this.features.set(r.data));
      this.featureFlags.refresh();
    }
    if (set.has('audit') && (active === 'dashboard' || active === 'audit')) {
      this.loadAuditLogs();
    }
    if (set.has('apis') && (active === 'dashboard' || active === 'apis' || active === 'roles')) {
      this.api.get<PortalPermissionRuleDto[]>(ApiEndpoints.admin.apis, undefined, 'admin').subscribe((r) => r.success && r.data && this.apiRules.set(r.data));
    }
    if (set.has('roles') && (active === 'dashboard' || active === 'roles')) {
      this.api.get<RoleSummaryDto[]>(ApiEndpoints.admin.roles, undefined, 'admin').subscribe((r) => {
        if (r.success && r.data) {
          this.roles.set(r.data);
          if (!this.selectedRoleName() && r.data.length > 0) this.selectedRoleName.set(r.data[0].roleName);
        }
      });
      if (active === 'roles') {
        this.api.get<AdminUserAccessDto[]>(ApiEndpoints.admin.users, undefined, 'admin').subscribe((r) => r.success && r.data && this.users.set(r.data));
      }
    }
  }

  private markUpdated(): void {
    try {
      this.lastUpdatedText.set(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch {}
  }

  private notifyNewActivity(next: AdminDashboardStatsDto): void {
    const prev = this.prevStats;
    this.prevStats = next;
    if (!prev) return;

    const newReports = next.pendingReports - prev.pendingReports;
    const newFeedback = next.feedbackCount - prev.feedbackCount;
    const newErrors = next.recentErrorCount - prev.recentErrorCount;

    if (newReports > 0) this.toast.info(`+${newReports} new pending safety report${newReports > 1 ? 's' : ''}!`);
    if (newFeedback > 0) this.toast.info(`+${newFeedback} new feedback ticket${newFeedback > 1 ? 's' : ''}!`);
    if (newErrors > 0) this.toast.error(`+${newErrors} new error/security event${newErrors > 1 ? 's' : ''} logged!`);
  }

  goTo(section: 'dashboard' | 'apis' | 'roles' | 'safety' | 'feedback' | 'features' | 'audit'): void {
    this.router.navigate(section === 'dashboard' ? ['/admin'] : ['/admin', section]);
  }

  sectionTitle(): string {
    switch (this.tab()) {
      case 'apis': return 'Portal APIs';
      case 'roles': return 'Roles & Users';
      case 'safety': return 'Safety Reports';
      case 'feedback': return 'Feedback Tickets';
      case 'features': return 'Features (Alpha / Beta / Live)';
      case 'audit': return 'Audit & Error Logs';
      default: return 'Admin Dashboard';
    }
  }

  sectionSubtitle(): string {
    switch (this.tab()) {
      case 'apis': return 'Permissions · Enable or disable API access across Website (:5150), App (:5152) & Admin (:5151)';
      case 'roles': return 'Permissions · Create roles, configure API matrices & assign roles to users';
      case 'safety': return 'User Moderation · Review and resolve member safety reports';
      case 'feedback': return 'User Moderation · Feedback and issue reports submitted by members';
      case 'features': return 'Roll out new features safely: Alpha (Admin preview) → Beta → Live';
      case 'audit': return 'Tamper-evident SHA-256 hash-chained log of errors, security events & user IPs';
      default: return 'Live platform overview · Users, activity, plans, queues & audit health';
    }
  }

  pendingReportsList(): SafetyReportDto[] {
    return this.safetyReports().filter((r) => r.status === 'Pending');
  }

  activeRole(): RoleSummaryDto | undefined {
    const list = this.roles();
    if (!list.length) return undefined;
    return list.find((r) => r.roleName === this.selectedRoleName()) ?? list[0];
  }

  loadAll(_silent = false): void {
    this.loading.set(true);
    this.errorMessage.set('');

    this.api.get<AdminDashboardStatsDto>(ApiEndpoints.admin.dashboard, undefined, 'admin').subscribe((r) => {
      if (r.success && r.data) {
        this.errorMessage.set('');
        this.stats.set(r.data);
        this.prevStats = r.data;
        this.markUpdated();
      } else if (!this.errorMessage()) {
        this.errorMessage.set(r.message || 'Unable to connect to Admin API (:5151).');
      }
    });

    this.api.get<PortalPermissionRuleDto[]>(ApiEndpoints.admin.apis, undefined, 'admin').subscribe((r) => {
      this.loading.set(false);
      if (r.success && r.data) {
        this.apiRules.set(r.data);
      } else {
        this.errorMessage.set(r.message || 'Unable to connect to Admin API (:5151).');
      }
    });

    this.api.get<RoleSummaryDto[]>(ApiEndpoints.admin.roles, undefined, 'admin').subscribe((r) => {
      if (r.success && r.data) {
        this.roles.set(r.data);
        if (!this.selectedRoleName() && r.data.length > 0) {
          this.selectedRoleName.set(r.data[0].roleName);
        }
      }
    });

    this.api.get<AdminUserAccessDto[]>(ApiEndpoints.admin.users, undefined, 'admin').subscribe((r) => r.success && r.data && this.users.set(r.data));
    this.api.get<SafetyReportDto[]>(ApiEndpoints.safety.adminQueue, undefined, 'admin').subscribe((r) => r.success && r.data && this.safetyReports.set(r.data));
    this.api.get<FeedbackSubmissionDto[]>(ApiEndpoints.feedback.adminList, undefined, 'admin').subscribe((r) => r.success && r.data && this.feedbacks.set(r.data));
    this.api.get<FeatureFlagDto[]>(ApiEndpoints.admin.features, undefined, 'admin').subscribe((r) => r.success && r.data && this.features.set(r.data));
    this.featureFlags.refresh();
    this.loadAuditLogs();
  }

  loadAuditLogs(): void {
    this.api.get<AuditLogDto[]>(ApiEndpoints.admin.auditLogs, {
      level: this.auditLevel,
      source: this.auditSource,
      search: this.auditSearch.trim() || undefined,
      limit: 150
    }, 'admin').subscribe((r) => {
      if (r.success && r.data) this.auditLogs.set(r.data);
    });
    this.api.get<AuditChainVerificationDto>(ApiEndpoints.admin.verifyAuditLogs, undefined, 'admin').subscribe((r) => {
      if (r.success && r.data) this.chainStatus.set(r.data);
    });
  }

  verifyAuditChain(): void {
    this.api.get<AuditChainVerificationDto>(ApiEndpoints.admin.verifyAuditLogs, undefined, 'admin').subscribe((r) => {
      if (r.success && r.data) {
        this.chainStatus.set(r.data);
        if (r.data.isValid) {
          this.toast.success(`Hash chain verified! All ${r.data.totalBlocks} blocks are intact.`);
        } else {
          this.toast.error(r.data.brokenReason || 'Audit chain tamper detected!');
        }
      }
    });
  }

  formatLogTime(iso: string): string {
    try { return new Date(iso).toLocaleString(); } catch { return iso; }
  }

  createFeature(): void {
    if (!this.newFeature.key.trim() || !this.newFeature.name.trim()) return;
    this.api.post<FeatureFlagDto>(ApiEndpoints.admin.features, this.newFeature, 'admin').subscribe((r) => {
      if (r.success) {
        this.toast.success(r.message || 'Feature created.');
        this.newFeature = { key: '', name: '', description: '', stage: 'Alpha' };
        this.loadAll();
      } else {
        this.toast.error(r.message || 'Could not create feature.');
      }
    });
  }

  setFeatureStage(key: string, stage: FeatureStage): void {
    this.api.put<FeatureFlagDto>(ApiEndpoints.admin.updateFeatureStage(key), { stage }, 'admin').subscribe((r) => {
      if (r.success) {
        this.toast.success(r.message || `Updated to ${stage}.`);
        this.loadAll();
      } else {
        this.toast.error(r.message || 'Failed to update stage.');
      }
    });
  }

  togglePortal(permissionCode: string, portal: string, isAllowed: boolean): void {
    this.api.post(ApiEndpoints.admin.portalPermission, { permissionCode, portal, isAllowed }, 'admin')
      .subscribe((r) => {
        if (r.success) { this.toast.success(r.message || 'Portal rule updated.'); this.loadAll(); }
        else this.toast.error(r.message || 'Failed.');
      });
  }

  toggleNewApiRole(roleName: string): void {
    const exists = this.newApiRule.grantRoles.includes(roleName);
    this.newApiRule.grantRoles = exists
      ? this.newApiRule.grantRoles.filter((r) => r !== roleName)
      : [...this.newApiRule.grantRoles, roleName];
  }

  createPortalApi(): void {
    if (!this.newApiRule.permissionCode.trim() || !this.newApiRule.moduleCode.trim()) return;
    this.api.post<PortalPermissionRuleDto>(ApiEndpoints.admin.apis, this.newApiRule, 'admin').subscribe((r) => {
      if (r.success) {
        this.toast.success(r.message || 'API rule added.');
        this.newApiRule = {
          moduleCode: '',
          permissionCode: '',
          controllerName: '',
          routesSummary: '',
          description: '',
          websiteAllowed: true,
          appAllowed: true,
          adminAllowed: false,
          grantRoles: ['Admin', 'Member']
        };
        this.showAddApiForm.set(false);
        this.loadAll();
      } else {
        this.toast.error(r.message || 'Could not create API rule.');
      }
    });
  }

  syncPortalApis(): void {
    this.syncingApis.set(true);
    this.api.post<SyncPortalApisResultDto>(ApiEndpoints.admin.syncApis, {}, 'admin').subscribe((r) => {
      this.syncingApis.set(false);
      if (r.success) {
        this.toast.success(r.message || 'Controllers synced.');
        this.loadAll();
      } else {
        this.toast.error(r.message || 'Could not sync controllers.');
      }
    });
  }

  copyControllerTemplate(): void {
    navigator.clipboard?.writeText(this.controllerTemplate).then(() => this.toast.info('Controller template copied.'));
  }

  toggleRolePermission(roleName: string, permissionCode: string, isGranted: boolean): void {
    this.api.post(ApiEndpoints.admin.rolePermission, { roleName, permissionCode, isGranted }, 'admin')
      .subscribe((r) => {
        if (r.success) { this.toast.success(`${roleName}: ${permissionCode} ${isGranted ? 'enabled' : 'disabled'}.`); this.loadAll(); }
        else this.toast.error(r.message || 'Failed to update role permission.');
      });
  }

  createRole(): void {
    if (!this.newRoleName.trim()) return;
    this.api.post(ApiEndpoints.admin.roles, { roleName: this.newRoleName.trim() }, 'admin').subscribe((r) => {
      if (r.success) {
        this.selectedRoleName.set(this.newRoleName.trim());
        this.newRoleName = '';
        this.toast.success('Role created.');
        this.loadAll();
      } else this.toast.error(r.message || 'Failed.');
    });
  }

  toggleUserRole(u: AdminUserAccessDto, roleName: string): void {
    const assign = !u.roles.includes(roleName);
    this.api.post(ApiEndpoints.admin.userRole, { encryptedUserId: u.encryptedUserId, roleName, assign }, 'admin')
      .subscribe((r) => {
        if (r.success) { this.toast.success('Role updated.'); this.loadAll(); }
        else this.toast.error(r.message || 'Failed.');
      });
  }

  resolveSafety(token: string, status: string): void {
    this.api.post(ApiEndpoints.safety.adminResolve(token), { status }, 'admin').subscribe((r) => {
      if (r.success) { this.toast.success(`Marked ${status}`); this.loadAll(); }
    });
  }
}
