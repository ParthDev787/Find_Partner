import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { AuthStore } from '../../core/auth/auth.store';
import { AuthResponseDto, UsernameAvailabilityDto } from '../../core/models/api.models';
import { CryptoService } from '../../core/services/crypto.service';
import { RealtimeService } from '../../core/services/realtime.service';
import { ThemeService } from '../../core/services/theme.service';
import { environment } from '../../../environments/environment';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-auth-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="min-h-screen flex flex-col bg-transparent">
      <!-- Frosted Glass Brand Bar -->
      <header class="w-full glass-nav">
        <div class="flex items-center px-4 sm:px-6 max-w-7xl mx-auto h-14 sm:h-16 gap-2.5 sm:gap-3">
          <span class="w-10 h-10 rounded-xl bg-accent border-2 border-base-content shadow-[2px_2px_0_var(--color-base-content)] flex items-center justify-center text-accent-content">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="size-5">
              <path d="m11.645 20.91-.007-.003-.022-.012a15.247 15.247 0 0 1-.383-.218 25.18 25.18 0 0 1-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0 1 12 5.052 5.5 5.5 0 0 1 16.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 0 1-4.244 3.17 15.247 15.247 0 0 1-.383.219l-.022.012-.007.004-.003.001a.752.752 0 0 1-.704 0l-.003-.001Z" />
            </svg>
          </span>
          <span class="text-xl font-extrabold tracking-tight text-base-content">FindRightPerson</span>
        </div>
      </header>

      <div class="flex-1 flex items-center justify-center p-4">
        <div class="card w-full max-w-md overflow-hidden">
          <div class="glass-butter border-b-2 border-base-content px-6 py-5 text-center">
            <h1 class="text-2xl font-extrabold tracking-tight text-base-content">Find Your Match</h1>
            <p class="text-xs opacity-75 font-semibold mt-1">Meet Genuine People · Live &amp; Private Chat</p>
          </div>

          <div class="card-body gap-4 p-4 sm:p-6">
            <div role="tablist" class="tabs tabs-boxed w-full">
              <button type="button" role="tab" class="tab flex-1" [class.tab-active]="mode() === 'login'" (click)="mode.set('login')">
                Sign In
              </button>
              <button type="button" role="tab" class="tab flex-1" [class.tab-active]="mode() === 'register'" (click)="mode.set('register')">
                Create Account
              </button>
            </div>

            @if (mode() === 'login') {
              <form class="space-y-3" (ngSubmit)="submitLogin()">
                <div>
                  <input class="input input-bordered w-full" [(ngModel)]="loginForm.username" name="username"
                         placeholder="Username" autocomplete="username" required />
                </div>
                <input class="input input-bordered w-full" type="password" [(ngModel)]="loginForm.password" name="password"
                       placeholder="Password" autocomplete="current-password" required />
                <button type="submit" class="btn btn-primary w-full rounded-xl shadow-sm" [disabled]="loading()">
                  {{ loading() ? 'Signing in...' : 'Sign In' }}
                </button>
              </form>

              @if (showDemoButtons) {
                <div class="divider text-xs opacity-60">Quick Demo Accounts</div>
                <div class="grid grid-cols-2 gap-2">
                  @for (demo of demoAccounts; track demo.username) {
                    <button type="button"
                            class="btn btn-outline btn-xs rounded-lg"
                            [class.btn-secondary]="demo.secondary"
                            (click)="fillDemo(demo.username, demo.password)">
                      {{ demo.label }}
                    </button>
                  }
                </div>
              }
            } @else {
              <form class="space-y-2.5" (ngSubmit)="submitRegister()">
                <div>
                  <input class="input input-bordered input-sm w-full" [(ngModel)]="regForm.username" name="regUser"
                         (blur)="checkUsername()" placeholder="Unique @username (used for login)" autocomplete="username" required />
                  @if (usernameStatus()) {
                    <p class="text-xs mt-1 px-1 font-semibold" [class.text-success]="usernameAvailable()" [class.text-error]="!usernameAvailable()">
                      {{ usernameStatus() }}
                    </p>
                  }
                </div>
                <input class="input input-bordered input-sm w-full" [(ngModel)]="regForm.fullName" name="regName"
                       placeholder="Profile Name (visible to everyone)" required />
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
                       placeholder="Strong password (8+ chars, Aa1!)" autocomplete="new-password" required />
                <button type="submit" class="btn btn-primary btn-sm w-full mt-1 rounded-xl" [disabled]="loading()">
                  {{ loading() ? 'Creating account...' : 'Create Account' }}
                </button>
              </form>
            }
          </div>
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
  private readonly theme = inject(ThemeService);
  private readonly toast = inject(ToastService);

  readonly mode = signal<'login' | 'register'>('login');
  readonly loading = signal(false);
  readonly usernameStatus = signal('');
  readonly usernameAvailable = signal(false);
  readonly showDemoButtons = environment.enableDemoQuickLogin && environment.demoAccounts.length > 0;
  readonly demoAccounts = environment.demoAccounts;

  loginForm = { username: '', password: '' };
  regForm = {
    username: '', email: '', fullName: '', password: '',
    age: 24, gender: 'Male', interestedIn: 'Everyone', city: 'Mumbai'
  };

  ngOnInit(): void {
    this.theme.applyDefaultTheme();
    if (this.route.snapshot.data['mode'] === 'register') this.mode.set('register');
  }

  fillDemo(username: string, password: string): void {
    this.loginForm = { username, password };
    this.submitLogin();
  }

  checkUsername(): void {
    const clean = this.regForm.username.trim().replace(/^@/, '');
    if (!clean) {
      this.usernameStatus.set('');
      return;
    }
    this.api.get<UsernameAvailabilityDto>(ApiEndpoints.auth.checkUsername, { username: clean })
      .subscribe((res) => {
        if (res.success && res.data) {
          this.usernameAvailable.set(res.data.isAvailable);
          this.usernameStatus.set(res.data.message);
        }
      });
  }

  submitLogin(): void {
    const raw = this.loginForm.username.trim().replace(/^@/, '');
    if (!raw) {
      this.toast.warning('Please enter your unique @username.');
      return;
    }
    if (raw.includes('@')) {
      this.toast.warning('Please sign in using your unique @username (not email).');
      return;
    }
    this.loading.set(true);
    this.api.post<AuthResponseDto>(ApiEndpoints.auth.login, {
      username: raw,
      password: this.loginForm.password
    }).subscribe((res) => this.handleAuthResult(res));
  }

  submitRegister(): void {
    const username = this.regForm.username.trim().replace(/^@/, '');
    if (!username) {
      this.toast.warning('Please choose a unique @username.');
      return;
    }
    this.loading.set(true);
    this.api.post<AuthResponseDto>(ApiEndpoints.auth.register, {
      ...this.regForm,
      username,
      email: this.regForm.email.trim() || null
    }).subscribe((res) => this.handleAuthResult(res));
  }

  private handleAuthResult(res: { success: boolean; data?: AuthResponseDto; message?: string }): void {
    this.loading.set(false);
    if (!res.success || !res.data) {
      this.toast.error(res.message || 'Authentication failed.');
      return;
    }
    this.authStore.setSession(res.data);
    this.theme.applyUserTheme(res.data.username);
    this.crypto.initializeIdentity(res.data.publicHandle || res.data.username);
    this.realtime.connect();
    this.router.navigateByUrl(this.authStore.isModerator() ? '/admin' : '/discover');
  }
}
