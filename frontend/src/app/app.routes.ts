import { Routes } from '@angular/router';
import { adminGuard, authGuard } from './core/auth/route.guards';
import { AppShellComponent } from './shared-ui/layout/app-shell.component';
import { NotAuthorizedComponent } from './shared-ui/layout/not-authorized.component';

export const routes: Routes = [
  {
    path: 'auth/login',
    loadComponent: () => import('./modules/auth/auth-page.component').then((m) => m.AuthPageComponent),
    data: { mode: 'login' }
  },
  {
    path: 'auth/register',
    loadComponent: () => import('./modules/auth/auth-page.component').then((m) => m.AuthPageComponent),
    data: { mode: 'register' }
  },
  {
    path: '',
    component: AppShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'discover', pathMatch: 'full' },
      {
        path: 'discover',
        loadComponent: () => import('./modules/discovery/discover-feed.component').then((m) => m.DiscoverFeedComponent)
      },
      {
        path: 'matches',
        loadComponent: () => import('./modules/matches/matches-page.component').then((m) => m.MatchesPageComponent)
      },
      {
        path: 'chat',
        loadComponent: () => import('./modules/chat/chat-inbox.component').then((m) => m.ChatInboxComponent)
      },
      {
        path: 'profiles/me',
        loadComponent: () => import('./modules/profiles/profile-page.component').then((m) => m.ProfilePageComponent)
      },
      {
        path: 'subscriptions',
        loadComponent: () => import('./modules/subscriptions/subscriptions-page.component').then((m) => m.SubscriptionsPageComponent)
      },
      {
        path: 'safety',
        loadComponent: () => import('./modules/safety/safety-page.component').then((m) => m.SafetyPageComponent)
      },
      {
        path: 'admin',
        canActivate: [adminGuard],
        loadComponent: () => import('./portals/admin-portal/admin-dashboard.component').then((m) => m.AdminDashboardComponent)
      },
      { path: 'not-authorized', component: NotAuthorizedComponent }
    ]
  },
  { path: '**', redirectTo: '' }
];
