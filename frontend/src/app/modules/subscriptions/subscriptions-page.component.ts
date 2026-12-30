import { Component, OnInit, inject, signal } from '@angular/core';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { SubscriptionPlanDto, UserSubscriptionDto } from '../../core/models/api.models';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-subscriptions-page',
  standalone: true,
  template: `
    <div class="max-w-5xl mx-auto w-full flex flex-col gap-4 md:h-full md:min-h-0">
      <h1 class="text-2xl font-bold shrink-0">Membership Plans</h1>

      @if (current(); as sub) {
        <div class="card bg-base-100 border border-primary/40 shadow p-5 shrink-0">
          <div class="flex flex-wrap justify-between items-center gap-3">
            <div>
              <span class="badge badge-primary">Active Plan</span>
              <h2 class="text-xl font-bold mt-1">{{ sub.planName }}</h2>
            </div>
            <div class="flex flex-wrap gap-4 text-sm">
              <div>Photo Limit: <b>{{ sub.maxPhotos ?? maxForCode(sub.planCode) }} max</b></div>
              <div>Daily Swipes: <b>{{ sub.dailyLikesUsed }} / {{ sub.dailyLikesLimit }}</b></div>
              <div>Weekly Super Likes: <b>{{ sub.weeklySuperLikesUsed }} / {{ sub.superLikesPerWeek }}</b></div>
            </div>
          </div>
        </div>
      }

      <div class="grid grid-cols-1 md:grid-cols-3 gap-5 content-start md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 pb-1 sleek-scroll">
        @for (plan of plans(); track plan.code) {
          <div class="card bg-base-100 border border-base-300 shadow p-5 flex flex-col justify-between gap-4">
            <div class="space-y-3">
              <div class="flex flex-wrap justify-between items-center gap-2">
                <h3 class="text-lg font-bold">{{ plan.name }}</h3>
                <span class="text-2xl font-extrabold text-primary">\${{ plan.monthlyPrice }}<span class="text-xs opacity-60">/mo</span></span>
              </div>
              <div class="badge badge-outline badge-sm font-bold">
                Up to {{ plan.maxPhotos ?? maxForCode(plan.code) }} profile photo{{ (plan.maxPhotos ?? maxForCode(plan.code)) > 1 ? 's' : '' }}
              </div>
              <ul class="space-y-1.5 text-sm">
                @for (f of plan.features; track f) {
                  <li>✓ {{ f }}</li>
                }
              </ul>
            </div>
            <button type="button"
                    class="btn btn-sm w-full"
                    [class.btn-primary]="current()?.planCode !== plan.code && !isDowngrade(plan.code)"
                    [class.btn-outline]="isDowngrade(plan.code)"
                    [disabled]="current()?.planCode === plan.code"
                    (click)="subscribe(plan.code)">
              @if (current()?.planCode === plan.code) {
                Current Plan
              } @else if (plan.code === 'FREE') {
                Cancel Plan (Switch to Free)
              } @else if (isDowngrade(plan.code)) {
                Downgrade to {{ plan.name }}
              } @else {
                Choose {{ plan.name }}
              }
            </button>
          </div>
        }
      </div>
    </div>
  `
})
export class SubscriptionsPageComponent implements OnInit {
  private readonly api = inject(PortalApiService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmDialogService);

  readonly plans = signal<SubscriptionPlanDto[]>([]);
  readonly current = signal<UserSubscriptionDto | null>(null);

  ngOnInit(): void {
    this.api.get<SubscriptionPlanDto[]>(ApiEndpoints.subscriptions.plans).subscribe((r) => r.success && r.data && this.plans.set(r.data));
    this.loadCurrent();
  }

  loadCurrent(): void {
    this.api.get<UserSubscriptionDto>(ApiEndpoints.subscriptions.current).subscribe((r) => r.success && r.data && this.current.set(r.data));
  }

  maxForCode(code: string): number {
    const upper = (code || '').toUpperCase();
    if (upper === 'GOLD') return 5;
    if (upper === 'PLUS') return 3;
    return 1;
  }

  isDowngrade(targetCode: string): boolean {
    const cur = (this.current()?.planCode || 'FREE').toUpperCase();
    return this.maxForCode(targetCode) < this.maxForCode(cur);
  }

  async subscribe(planCode: string): Promise<void> {
    if (this.isDowngrade(planCode)) {
      const targetMax = this.maxForCode(planCode);
      const msg = planCode === 'FREE'
        ? `Cancel your current plan and return to Spark Free (${targetMax} photo max)? Existing extra photos stay visible, but changing Main photo will lock until you remove extra photos (or remove all and upload a new one).`
        : `Downgrade to Spark Plus (${targetMax} photos max)? Extra photos stay visible, but changing Main photo will lock until within limit.`;
      const ok = await this.confirm.confirm('Change Plan', msg, planCode === 'FREE' ? 'Cancel Plan' : 'Downgrade');
      if (!ok) return;
    }

    this.api.post<UserSubscriptionDto>(ApiEndpoints.subscriptions.subscribe, { planCode }).subscribe((r) => {
      if (r.success && r.data) {
        this.current.set(r.data);
        this.toast.success(`Switched to ${r.data.planName}!`);
      } else {
        this.toast.error(r.message || 'Could not update plan.');
      }
    });
  }
}
