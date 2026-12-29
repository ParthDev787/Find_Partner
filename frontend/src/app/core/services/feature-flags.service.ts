import { Injectable, inject, signal } from '@angular/core';
import { ApiEndpoints } from '../api-client/api-endpoints';
import { PortalApiService } from '../api-client/portal-api.service';
import { FeatureFlagDto, FeatureStage } from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class FeatureFlagsService {
  private readonly api = inject(PortalApiService);

  readonly flags = signal<FeatureFlagDto[]>([]);
  readonly loaded = signal(false);

  refresh(): void {
    this.api.get<FeatureFlagDto[]>(ApiEndpoints.platform.features).subscribe((res) => {
      if (res.success && res.data) {
        this.flags.set(res.data);
      }
      this.loaded.set(true);
    });
  }

  getFlag(key: string): FeatureFlagDto | undefined {
    return this.flags().find((f) => f.key === key);
  }

  stageOf(key: string): FeatureStage | 'Disabled' {
    return this.getFlag(key)?.stage ?? 'Disabled';
  }

  isVisible(key: string): boolean {
    const flag = this.getFlag(key);
    return !!flag && flag.stage !== 'Disabled';
  }

  clear(): void {
    this.flags.set([]);
    this.loaded.set(false);
  }
}
