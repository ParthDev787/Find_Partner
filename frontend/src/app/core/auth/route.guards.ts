import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthStore } from './auth.store';

export const authGuard: CanActivateFn = () => {
  const store = inject(AuthStore);
  const router = inject(Router);
  return store.isAuthenticated() ? true : router.createUrlTree(['/auth/login']);
};

export const adminGuard: CanActivateFn = () => {
  const store = inject(AuthStore);
  const router = inject(Router);
  if (!store.isAuthenticated()) return router.createUrlTree(['/auth/login']);
  return store.isModerator() ? true : router.createUrlTree(['/not-authorized']);
};

export const defaultLandingGuard: CanActivateFn = () => {
  const store = inject(AuthStore);
  const router = inject(Router);
  if (!store.isAuthenticated()) return router.createUrlTree(['/auth/login']);
  return router.createUrlTree([store.isModerator() ? '/admin' : '/discover']);
};

export const permissionGuard = (permissionCode: string): CanActivateFn => () => {
  const store = inject(AuthStore);
  const router = inject(Router);
  if (!store.isAuthenticated()) return router.createUrlTree(['/auth/login']);
  return store.hasPermission(permissionCode) ? true : router.createUrlTree(['/not-authorized']);
};
