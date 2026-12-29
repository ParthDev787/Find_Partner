import { Component, OnInit, inject, signal } from '@angular/core';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { SubscriptionPlanDto, UserSubscriptionDto } from '../../core/models/api.models';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-subscriptions-page',
  standalone: true,
  template: `
    <div class="max-w-5xl mx-auto space-y-6">
      <h1 class="text-2xl font-bold">Membership Plans &amp; Quotas</h1>

      @if (current(); as sub) {
        <div class="card bg-base-100 border border-primary/40 shadow p-5">
          <div class="flex flex-wrap justify-between items-center gap-3">
            <div>
              <span class="badge badge-primary">Active Plan</span>
              <h2 class="text-xl font-bold mt-1">{{ sub.planName }}</h2>
            </div>
            <div class="flex gap-4 text-sm">
              <div>Daily Swipes: <b>{{ sub.dailyLikesUsed }} / {{ sub.dailyLikesLimit }}</b></div>
              <div>Weekly Super Likes: <b>{{ sub.weeklySuperLikesUsed }} / {{ sub.superLikesPerWeek }}</b></div>
            </div>
          </div>
        </div>
      }

      <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
        @for (plan of plans(); track plan.code) {
          <div class="card bg-base-100 border border-base-300 shadow p-5 flex flex-col justify-between gap-4">
            <div class="space-y-3">
              <div class="flex justify-between items-center">
                <h3 class="text-lg font-bold">{{ plan.name }}</h3>
                <span class="text-2xl font-extrabold text-primary">\${{ plan.monthlyPrice }}<span class="text-xs opacity-60">/mo</span></span>
              </div>
              <ul class="space-y-1.5 text-sm">
                @for (f of plan.features; track f) {
                  <li>✓ {{ f }}</li>
                }
              </ul>
            </div>
            <button type="button"
                    class="btn btn-sm w-full"
                    [class.btn-primary]="current()?.planCode !== plan.code"
                    [disabled]="current()?.planCode === plan.code"
                    (click)="subscribe(plan.code)">
              {{ current()?.planCode === plan.code ? 'Current Plan' : 'Choose ' + plan.name }}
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

  readonly plans = signal<SubscriptionPlanDto[]>([]);
  readonly current = signal<UserSubscriptionDto | null>(null);

  ngOnInit(): void {
    this.api.get<SubscriptionPlanDto[]>(ApiEndpoints.subscriptions.plans).subscribe((r) => r.success && r.data && this.plans.set(r.data));
    this.loadCurrent();
  }

  loadCurrent(): void {
    this.api.get<UserSubscriptionDto>(ApiEndpoints.subscriptions.current).subscribe((r) => r.success && r.data && this.current.set(r.data));
  }

  subscribe(planCode: string): void {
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
