import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-authorized',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="hero min-h-[60vh]">
      <div class="hero-content text-center">
        <div class="max-w-md space-y-4">
          <h1 class="text-4xl font-bold text-error">Access Denied</h1>
          <p class="opacity-80">You do not have permission to open this portal section.</p>
          <a routerLink="/discover" class="btn btn-primary btn-sm">Return to Discover</a>
        </div>
      </div>
    </div>
  `
})
export class NotAuthorizedComponent {}
