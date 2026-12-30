import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { BlockedUserDto, ReportableMemberDto, SafetyReportDto } from '../../core/models/api.models';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-safety-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="max-w-5xl mx-auto w-full flex flex-col gap-4 md:h-full md:min-h-0">
      <h1 class="text-2xl font-bold shrink-0">Safety Center</h1>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-6 md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 pb-1 content-start sleek-scroll">
        <div class="card bg-base-100 border border-base-300 shadow p-5 space-y-3">
          <h2 class="font-bold text-lg">Report a Matched Member</h2>
          <select class="select select-bordered select-sm w-full" [(ngModel)]="form.reportedUserToken">
            <option value="">Select matched member...</option>
            @for (m of reportable(); track m.encryptedUserId) {
              <option [value]="m.encryptedUserId">{{ m.fullName }}</option>
            }
          </select>
          <select class="select select-bordered select-sm w-full" [(ngModel)]="form.category">
            <option value="Harassment">Harassment or bullying</option>
            <option value="Spam">Spam / Scam</option>
            <option value="FakeProfile">Fake Profile</option>
            <option value="Inappropriate">Inappropriate Content</option>
            <option value="HateSpeech">Hate Speech or Threats</option>
            <option value="Other">Other (specify issue)</option>
          </select>
          @if (form.category === 'Other') {
            <input class="input input-bordered input-sm w-full"
                   [(ngModel)]="form.otherIssue"
                   placeholder="What is the issue? (required)" />
          } @else {
            <input class="input input-bordered input-sm w-full"
                   [(ngModel)]="form.reason"
                   placeholder="Short reason (optional)" />
          }
          <textarea class="textarea textarea-bordered w-full h-24"
                    [(ngModel)]="form.details"
                    [placeholder]="form.category === 'Other' ? 'Description of what happened (required)...' : 'Description / additional details...'"></textarea>
          <button type="button" class="btn btn-warning btn-sm" (click)="submitReport()">Submit Safety Report</button>
        </div>

        <div class="card bg-base-100 border border-base-300 shadow p-5 space-y-3">
          <h2 class="font-bold text-lg">Blocked Users ({{ blocks().length }})</h2>
          @for (b of blocks(); track b.encryptedUserId) {
            <div class="flex items-center justify-between gap-2 p-2 rounded border border-base-200 min-w-0">
              <span class="text-sm font-medium truncate">{{ b.fullName }}</span>
              <button type="button" class="btn btn-xs btn-outline shrink-0" (click)="unblock(b.encryptedUserId)">Unblock</button>
            </div>
          } @empty {
            <p class="text-sm opacity-70">No blocked users.</p>
          }
        </div>
      </div>

      <div class="card bg-base-100 border border-base-300 shadow p-5 space-y-3">
        <h2 class="font-bold text-lg">My Submitted Safety Reports</h2>
        <div class="overflow-x-auto">
          <table class="table table-sm">
            <thead><tr><th>Member</th><th>Category</th><th>Reason</th><th>Status</th></tr></thead>
            <tbody>
              @for (r of myReports(); track r.encryptedReportId) {
                <tr>
                  <td>{{ r.reportedFullName }}</td>
                  <td>{{ r.category }}</td>
                  <td>{{ r.reason }}</td>
                  <td><span class="badge badge-sm">{{ r.status }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="text-center opacity-60">No reports filed.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `
})
export class SafetyPageComponent implements OnInit {
  private readonly api = inject(PortalApiService);
  private readonly toast = inject(ToastService);

  readonly reportable = signal<ReportableMemberDto[]>([]);
  readonly blocks = signal<BlockedUserDto[]>([]);
  readonly myReports = signal<SafetyReportDto[]>([]);

  form = { reportedUserToken: '', category: 'Harassment', reason: '', otherIssue: '', details: '' };

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.get<ReportableMemberDto[]>(ApiEndpoints.safety.members).subscribe((r) => r.success && r.data && this.reportable.set(r.data));
    this.api.get<BlockedUserDto[]>(ApiEndpoints.safety.blocks).subscribe((r) => r.success && r.data && this.blocks.set(r.data));
    this.api.get<SafetyReportDto[]>(ApiEndpoints.safety.reports).subscribe((r) => r.success && r.data && this.myReports.set(r.data));
  }

  submitReport(): void {
    const isOther = this.form.category === 'Other';
    if (!this.form.reportedUserToken) {
      this.toast.warning('Please select a matched member.');
      return;
    }
    if (isOther && (!this.form.otherIssue.trim() || !this.form.details.trim())) {
      this.toast.warning('Please specify what the issue is and add a description.');
      return;
    }
    const reason = isOther
      ? this.form.otherIssue.trim()
      : (this.form.reason.trim() || this.form.category);

    this.api.post(ApiEndpoints.safety.reports, {
      reportedUserToken: this.form.reportedUserToken,
      category: this.form.category,
      reason,
      details: this.form.details.trim() || null
    }).subscribe((r) => {
      if (r.success) {
        this.toast.success('Safety report submitted.');
        this.form = { reportedUserToken: '', category: 'Harassment', reason: '', otherIssue: '', details: '' };
        this.load();
      } else {
        this.toast.error(r.message || 'Failed.');
      }
    });
  }

  unblock(userToken: string): void {
    this.api.delete(ApiEndpoints.safety.unblock(userToken)).subscribe((r) => {
      if (r.success) { this.toast.info('User unblocked.'); this.load(); }
    });
  }
}
