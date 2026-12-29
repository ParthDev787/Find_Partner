import { Routes } from '@angular/router';
import { adminGuard, authGuard, defaultLandingGuard } from './core/auth/route.guards';
import { AppShellComponent } from './shared-ui/layout/app-shell.component';
import { NotAuthorizedComponent } from './shared-ui/layout/not-authorized.component';
import { NotFoundComponent } from './shared-ui/layout/not-found.component';
import { ServerErrorComponent } from './shared-ui/layout/server-error.component';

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
      { path: '', pathMatch: 'full', canActivate: [defaultLandingGuard], component: NotFoundComponent },
      {
        path: 'discover',
        loadComponent: () => import('./modules/discovery/discover-feed.component').then((m) => m.DiscoverFeedComponent)
      },
      {
        path: 'search',
        loadComponent: () => import('./modules/search/search-page.component').then((m) => m.SearchPageComponent)
      },
      {
        path: 'matches',
        loadComponent: () => import('./modules/matches/matches-page.component').then((m) => m.MatchesPageComponent)
      },
      {
        path: 'visits',
        loadComponent: () => import('./modules/visits/visits-page.component').then((m) => m.VisitsPageComponent)
      },
      {
        path: 'favourites',
        loadComponent: () => import('./modules/favourites/favourites-page.component').then((m) => m.FavouritesPageComponent)
      },
      {
        path: 'cams',
        loadComponent: () => import('./modules/cams/cams-page.component').then((m) => m.CamsPageComponent)
      },
      {
        path: 'map',
        loadComponent: () => import('./modules/map/nearby-map.component').then((m) => m.NearbyMapComponent)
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
        children: [
          {
            path: '',
            pathMatch: 'full',
            data: { tab: 'dashboard' },
            loadComponent: () => import('./portals/admin-portal/admin-dashboard.component').then((m) => m.AdminDashboardComponent)
          },
          {
            path: 'apis',
            data: { tab: 'apis' },
            loadComponent: () => import('./portals/admin-portal/admin-dashboard.component').then((m) => m.AdminDashboardComponent)
          },
          {
            path: 'roles',
            data: { tab: 'roles' },
            loadComponent: () => import('./portals/admin-portal/admin-dashboard.component').then((m) => m.AdminDashboardComponent)
          },
          {
            path: 'photos',
            data: { tab: 'photos' },
            loadComponent: () => import('./portals/admin-portal/admin-dashboard.component').then((m) => m.AdminDashboardComponent)
          },
          {
            path: 'safety',
            data: { tab: 'safety' },
            loadComponent: () => import('./portals/admin-portal/admin-dashboard.component').then((m) => m.AdminDashboardComponent)
          },
          {
            path: 'feedback',
            data: { tab: 'feedback' },
            loadComponent: () => import('./portals/admin-portal/admin-dashboard.component').then((m) => m.AdminDashboardComponent)
          },
          {
            path: 'features',
            data: { tab: 'features' },
            loadComponent: () => import('./portals/admin-portal/admin-dashboard.component').then((m) => m.AdminDashboardComponent)
          },
          {
            path: 'audit',
            data: { tab: 'audit' },
            loadComponent: () => import('./portals/admin-portal/admin-dashboard.component').then((m) => m.AdminDashboardComponent)
          }
        ]
      },
      { path: 'not-authorized', component: NotAuthorizedComponent },
      { path: 'server-error', component: ServerErrorComponent },
      { path: 'not-found', component: NotFoundComponent }
    ]
  },
  { path: 'server-error', component: ServerErrorComponent },
  { path: '**', component: NotFoundComponent }
];
