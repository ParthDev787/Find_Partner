import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { AuthStore } from '../../core/auth/auth.store';
import { AuthResponseDto, UsernameAvailabilityDto } from '../../core/models/api.models';
import { CryptoService } from '../../core/services/crypto.service';
import { RealtimeService } from '../../core/services/realtime.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-auth-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-base-200 to-base-300">
      <div class="card w-full max-w-md bg-base-100 shadow-2xl border border-base-300">
        <div class="card-body gap-4">
          <div class="text-center">
            <h1 class="text-3xl font-extrabold text-primary">💖 FindRightPerson</h1>
            <p class="text-xs opacity-70 mt-1">Modular Dating · SignalR Live · Signal E2EE Chat</p>
          </div>

          <div role="tablist" class="tabs tabs-boxed">
            <button type="button" role="tab" class="tab flex-1" [class.tab-active]="mode() === 'login'" (click)="mode.set('login')">
              Sign In
            </button>
            <button type="button" role="tab" class="tab flex-1" [class.tab-active]="mode() === 'register'" (click)="mode.set('register')">
              Create Account
            </button>
          </div>

          @if (mode() === 'login') {
            <form class="space-y-3" (ngSubmit)="submitLogin()">
              <input class="input input-bordered w-full" [(ngModel)]="loginForm.username" name="username"
                     placeholder="Username or email" required />
              <input class="input input-bordered w-full" type="password" [(ngModel)]="loginForm.password" name="password"
                     placeholder="Password" required />
              <button type="submit" class="btn btn-primary w-full" [disabled]="loading()">
                {{ loading() ? 'Signing in...' : 'Sign In' }}
              </button>
            </form>

            <div class="divider text-xs opacity-60">Quick Demo Accounts</div>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" class="btn btn-outline btn-xs" (click)="fillDemo('alex', 'Demo@123')">
                Demo Member (alex)
              </button>
              <button type="button" class="btn btn-outline btn-secondary btn-xs" (click)="fillDemo('admin', 'Admin@123')">
                Admin (admin)
              </button>
            </div>
          } @else {
            <form class="space-y-2.5" (ngSubmit)="submitRegister()">
              <div>
                <input class="input input-bordered input-sm w-full" [(ngModel)]="regForm.username" name="regUser"
                       (blur)="checkUsername()" placeholder="Username (e.g. rohan_25)" required />
                @if (usernameStatus()) {
                  <p class="text-xs mt-1" [class.text-success]="usernameAvailable()" [class.text-error]="!usernameAvailable()">
                    {{ usernameStatus() }}
                  </p>
                }
              </div>
              <input class="input input-bordered input-sm w-full" type="email" [(ngModel)]="regForm.email" name="regEmail"
                     placeholder="Email address" required />
              <input class="input input-bordered input-sm w-full" [(ngModel)]="regForm.fullName" name="regName"
                     placeholder="Full Name" required />
              <div class="grid grid-cols-2 gap-2">
                <input class="input input-bordered input-sm" type="number" min="18" max="99"
                       [(ngModel)]="regForm.age" name="regAge" placeholder="Age (18+)" required />
                <select class="select select-bordered select-sm" [(ngModel)]="regForm.gender" name="regGender">
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <select class="select select-bordered select-sm" [(ngModel)]="regForm.interestedIn" name="regPref">
                  <option value="Everyone">Interested in Everyone</option>
                  <option value="Female">Interested in Women</option>
                  <option value="Male">Interested in Men</option>
                </select>
                <input class="input input-bordered input-sm" [(ngModel)]="regForm.city" name="regCity" placeholder="City" />
              </div>
              <input class="input input-bordered input-sm w-full" type="password" [(ngModel)]="regForm.password" name="regPass"
                     placeholder="Strong password (8+ chars, Aa1!)" required />
              <button type="submit" class="btn btn-primary btn-sm w-full mt-2" [disabled]="loading()">
                {{ loading() ? 'Creating account...' : 'Create Account' }}
              </button>
            </form>
          }
        </div>
      </div>
    </div>
  `
})
export class AuthPageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(PortalApiService);
  private readonly authStore = inject(AuthStore);
  private readonly crypto = inject(CryptoService);
  private readonly realtime = inject(RealtimeService);
  private readonly toast = inject(ToastService);

  readonly mode = signal<'login' | 'register'>('login');
  readonly loading = signal(false);
  readonly usernameStatus = signal('');
  readonly usernameAvailable = signal(false);

  loginForm = { username: '', password: '' };
  regForm = {
    username: '', email: '', fullName: '', password: '',
    age: 24, gender: 'Male', interestedIn: 'Everyone', city: 'Mumbai'
  };

  ngOnInit(): void {
    if (this.route.snapshot.data['mode'] === 'register') this.mode.set('register');
  }

  fillDemo(username: string, password: string): void {
    this.loginForm = { username, password };
    this.submitLogin();
  }

  checkUsername(): void {
    if (!this.regForm.username.trim()) return;
    this.api.get<UsernameAvailabilityDto>(ApiEndpoints.auth.checkUsername, { username: this.regForm.username })
      .subscribe((res) => {
        if (res.success && res.data) {
          this.usernameAvailable.set(res.data.isAvailable);
          this.usernameStatus.set(res.data.message);
        }
      });
  }

  submitLogin(): void {
    this.loading.set(true);
    this.api.post<AuthResponseDto>(ApiEndpoints.auth.login, this.loginForm).subscribe((res) => this.handleAuthResult(res));
  }

  submitRegister(): void {
    this.loading.set(true);
    this.api.post<AuthResponseDto>(ApiEndpoints.auth.register, this.regForm).subscribe((res) => this.handleAuthResult(res));
  }

  private handleAuthResult(res: { success: boolean; data?: AuthResponseDto; message?: string }): void {
    this.loading.set(false);
    if (!res.success || !res.data) {
      this.toast.error(res.message || 'Authentication failed.');
      return;
    }
    this.authStore.setSession(res.data);
    this.crypto.initializeIdentity(res.data.username);
    this.realtime.connect();
    this.toast.success(`Welcome, ${res.data.fullName}!`);
    this.router.navigateByUrl(this.authStore.isModerator() ? '/admin' : '/discover');
  }
}
