import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import {
  AdminUserAccessDto,
  FeedbackSubmissionDto,
  PhotoModerationItemDto,
  PortalPermissionRuleDto,
  RoleSummaryDto,
  SafetyReportDto
} from '../../core/models/api.models';
import { environment } from '../../../environments/environment';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="max-w-6xl mx-auto space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold">Admin &amp; Moderation Portal</h1>
          <p class="text-xs opacity-70">Connected to Admin API (:5151) with Portal RBAC</p>
        </div>
        <div role="tablist" class="tabs tabs-boxed">
          <button type="button" role="tab" class="tab" [class.tab-active]="tab() === 'apis'" (click)="tab.set('apis')">Portal APIs</button>
          <button type="button" role="tab" class="tab" [class.tab-active]="tab() === 'roles'" (click)="tab.set('roles')">Roles &amp; Users</button>
          <button type="button" role="tab" class="tab" [class.tab-active]="tab() === 'photos'" (click)="tab.set('photos')">Photos ({{ photos().length }})</button>
          <button type="button" role="tab" class="tab" [class.tab-active]="tab() === 'safety'" (click)="tab.set('safety')">Safety ({{ safetyReports().length }})</button>
          <button type="button" role="tab" class="tab" [class.tab-active]="tab() === 'feedback'" (click)="tab.set('feedback')">Feedback ({{ feedbacks().length }})</button>
        </div>
      </div>

      @if (tab() === 'apis') {
        <div class="card bg-base-100 border border-base-300 shadow p-4 overflow-x-auto">
          <table class="table table-sm">
            <thead><tr><th>Permission</th><th>Description</th><th>Website</th><th>App</th><th>Admin</th></tr></thead>
            <tbody>
              @for (rule of apiRules(); track rule.permissionCode) {
                <tr>
                  <td class="font-mono text-xs">{{ rule.permissionCode }}</td>
                  <td class="text-xs">{{ rule.description }}</td>
                  <td><input type="checkbox" class="toggle toggle-xs toggle-primary" [checked]="rule.websiteAllowed" (change)="togglePortal(rule.permissionCode, 'Website', !rule.websiteAllowed)" /></td>
                  <td><input type="checkbox" class="toggle toggle-xs toggle-primary" [checked]="rule.appAllowed" (change)="togglePortal(rule.permissionCode, 'App', !rule.appAllowed)" /></td>
                  <td><input type="checkbox" class="toggle toggle-xs toggle-primary" [checked]="rule.adminAllowed" (change)="togglePortal(rule.permissionCode, 'Admin', !rule.adminAllowed)" /></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      @if (tab() === 'roles') {
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="card bg-base-100 border border-base-300 shadow p-4 space-y-3">
            <h2 class="font-bold">Roles</h2>
            <div class="flex gap-2">
              <input class="input input-bordered input-xs flex-1" [(ngModel)]="newRoleName" placeholder="New role name..." />
              <button type="button" class="btn btn-primary btn-xs" (click)="createRole()">Create Role</button>
            </div>
            @for (role of roles(); track role.roleName) {
              <div class="border border-base-200 rounded p-3 space-y-1">
                <div class="font-semibold text-sm">{{ role.roleName }}</div>
                <div class="flex flex-wrap gap-1">
                  @for (p of role.permissions; track p) {
                    <span class="badge badge-outline badge-xs">{{ p }}</span>
                  }
                </div>
              </div>
            }
          </div>

          <div class="card bg-base-100 border border-base-300 shadow p-4 space-y-3">
            <h2 class="font-bold">Users &amp; Role Assignment</h2>
            @for (u of users(); track u.encryptedUserId) {
              <div class="border border-base-200 rounded p-3 flex items-center justify-between gap-2">
                <div>
                  <div class="font-semibold text-sm">{{ u.fullName }} (&#64;{{ u.username }})</div>
                  <div class="text-xs opacity-70">Roles: {{ u.roles.join(', ') }}</div>
                </div>
                <div class="flex gap-1">
                  @for (r of roles(); track r.roleName) {
                    <button type="button" class="btn btn-xs"
                            [class.btn-primary]="u.roles.includes(r.roleName)"
                            (click)="toggleUserRole(u, r.roleName)">
                      {{ r.roleName }}
                    </button>
                  }
                </div>
              </div>
            }
          </div>
        </div>
      }

      @if (tab() === 'photos') {
        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          @for (ph of photos(); track ph.encryptedPhotoId) {
            <div class="card bg-base-100 border border-base-300 shadow overflow-hidden">
              <img [src]="resolveUrl(ph.url)" class="h-48 w-full object-cover" />
              <div class="card-body p-3">
                <div class="text-sm font-bold">{{ ph.ownerFullName }} (&#64;{{ ph.ownerUsername }})</div>
                <div class="card-actions justify-end mt-2">
                  <button type="button" class="btn btn-error btn-xs" (click)="moderatePhoto(ph.encryptedPhotoId, false)">Reject</button>
                  <button type="button" class="btn btn-success btn-xs" (click)="moderatePhoto(ph.encryptedPhotoId, true)">Approve</button>
                </div>
              </div>
            </div>
          } @empty {
            <p class="opacity-70">No pending photos waiting for approval.</p>
          }
        </div>
      }

      @if (tab() === 'safety') {
        <div class="card bg-base-100 border border-base-300 shadow p-4 overflow-x-auto">
          <table class="table table-sm">
            <thead><tr><th>Reporter</th><th>Reported</th><th>Category</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              @for (r of safetyReports(); track r.encryptedReportId) {
                <tr>
                  <td>&#64;{{ r.reporterUsername }}</td>
                  <td>{{ r.reportedFullName }}</td>
                  <td>{{ r.category }}</td>
                  <td>{{ r.reason }}</td>
                  <td><span class="badge badge-sm">{{ r.status }}</span></td>
                  <td class="flex gap-1">
                    @if (r.status === 'Pending') {
                      <button type="button" class="btn btn-success btn-xs" (click)="resolveSafety(r.encryptedReportId, 'Resolved')">Resolve</button>
                      <button type="button" class="btn btn-ghost btn-xs" (click)="resolveSafety(r.encryptedReportId, 'Dismissed')">Dismiss</button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      @if (tab() === 'feedback') {
        <div class="card bg-base-100 border border-base-300 shadow p-4 overflow-x-auto">
          <table class="table table-sm">
            <thead><tr><th>User</th><th>Category</th><th>Description</th><th>Attachments</th><th>Status</th></tr></thead>
            <tbody>
              @for (f of feedbacks(); track f.encryptedFeedbackId) {
                <tr>
                  <td>&#64;{{ f.username }}</td>
                  <td>{{ f.category }}</td>
                  <td class="max-w-md truncate">{{ f.description }}</td>
                  <td>{{ f.imageCount }} img, {{ f.hasVideo ? '1 video' : 'no video' }}</td>
                  <td><span class="badge badge-sm">{{ f.status }}</span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `
})
export class AdminDashboardComponent implements OnInit {
  private readonly api = inject(PortalApiService);
  private readonly toast = inject(ToastService);

  readonly tab = signal<'apis' | 'roles' | 'photos' | 'safety' | 'feedback'>('apis');
  readonly apiRules = signal<PortalPermissionRuleDto[]>([]);
  readonly roles = signal<RoleSummaryDto[]>([]);
  readonly users = signal<AdminUserAccessDto[]>([]);
  readonly photos = signal<PhotoModerationItemDto[]>([]);
  readonly safetyReports = signal<SafetyReportDto[]>([]);
  readonly feedbacks = signal<FeedbackSubmissionDto[]>([]);

  newRoleName = '';

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.api.get<PortalPermissionRuleDto[]>(ApiEndpoints.admin.apis, undefined, 'admin').subscribe((r) => r.success && r.data && this.apiRules.set(r.data));
    this.api.get<RoleSummaryDto[]>(ApiEndpoints.admin.roles, undefined, 'admin').subscribe((r) => r.success && r.data && this.roles.set(r.data));
    this.api.get<AdminUserAccessDto[]>(ApiEndpoints.admin.users, undefined, 'admin').subscribe((r) => r.success && r.data && this.users.set(r.data));
    this.api.get<PhotoModerationItemDto[]>(ApiEndpoints.admin.pendingPhotos, undefined, 'admin').subscribe((r) => r.success && r.data && this.photos.set(r.data));
    this.api.get<SafetyReportDto[]>(ApiEndpoints.safety.adminQueue, undefined, 'admin').subscribe((r) => r.success && r.data && this.safetyReports.set(r.data));
    this.api.get<FeedbackSubmissionDto[]>(ApiEndpoints.feedback.adminList, undefined, 'admin').subscribe((r) => r.success && r.data && this.feedbacks.set(r.data));
  }

  resolveUrl(url: string): string {
    return url.startsWith('/') ? `${environment.adminApiBaseUrl}${url}` : url;
  }

  togglePortal(permissionCode: string, portal: string, isAllowed: boolean): void {
    this.api.post(ApiEndpoints.admin.portalPermission, { permissionCode, portal, isAllowed }, 'admin')
      .subscribe((r) => {
        if (r.success) { this.toast.success(r.message || 'Updated'); this.loadAll(); }
        else this.toast.error(r.message || 'Failed');
      });
  }

  createRole(): void {
    if (!this.newRoleName.trim()) return;
    this.api.post(ApiEndpoints.admin.roles, { roleName: this.newRoleName.trim() }, 'admin').subscribe((r) => {
      if (r.success) {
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

  moderatePhoto(token: string, approve: boolean): void {
    const url = approve ? ApiEndpoints.admin.approvePhoto(token) : ApiEndpoints.admin.rejectPhoto(token);
    this.api.post(url, {}, 'admin').subscribe((r) => {
      if (r.success) { this.toast.success(approve ? 'Approved' : 'Rejected'); this.loadAll(); }
    });
  }

  resolveSafety(token: string, status: string): void {
    this.api.post(ApiEndpoints.safety.adminResolve(token), { status }, 'admin').subscribe((r) => {
      if (r.success) { this.toast.success(`Marked ${status}`); this.loadAll(); }
    });
  }
}
