import { Injectable, inject, signal } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { Subject } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiEndpoints } from '../api-client/api-endpoints';
import { AuthStore } from '../auth/auth.store';
import { AdminDashboardStatsDto } from '../models/api.models';

export interface AdminLiveEvent {
  stats: AdminDashboardStatsDto;
  changedScopes: string[];
  timestampUtc: string;
}

@Injectable({ providedIn: 'root' })
export class AdminRealtimeService {
  private readonly authStore = inject(AuthStore);

  private hub?: signalR.HubConnection;
  private connectPromise?: Promise<void>;

  readonly connected = signal(false);
  readonly reconnecting = signal(false);
  readonly dataChanged$ = new Subject<AdminLiveEvent>();

  async connect(): Promise<void> {
    const token = this.authStore.token();
    if (!token || !this.authStore.isModerator()) return;
    if (this.hub?.state === signalR.HubConnectionState.Connected) {
      this.connected.set(true);
      this.reconnecting.set(false);
      return;
    }
    if (this.connectPromise) return this.connectPromise;

    this.hub = new signalR.HubConnectionBuilder()
      .withUrl(`${environment.adminApiBaseUrl}${ApiEndpoints.admin.adminHub}`, {
        accessTokenFactory: () => this.authStore.token()
      })
      .withAutomaticReconnect([0, 1000, 2500, 5000])
      .build();

    this.hub.on('AdminDataChanged', (payload: AdminLiveEvent) => {
      if (payload?.stats) {
        this.dataChanged$.next(payload);
      }
    });

    this.hub.onreconnecting(() => {
      this.connected.set(false);
      this.reconnecting.set(true);
    });

    this.hub.onreconnected(() => {
      this.connected.set(true);
      this.reconnecting.set(false);
    });

    this.hub.onclose(() => {
      this.connected.set(false);
      this.reconnecting.set(false);
    });

    this.connectPromise = (async () => {
      try {
        await this.hub!.start();
        this.connected.set(this.hub?.state === signalR.HubConnectionState.Connected);
        this.reconnecting.set(false);
      } catch {
        this.connected.set(false);
      } finally {
        this.connectPromise = undefined;
      }
    })();

    return this.connectPromise;
  }

  async disconnect(): Promise<void> {
    this.connectPromise = undefined;
    if (this.hub) {
      await this.hub.stop().catch(() => {});
      this.hub = undefined;
    }
    this.connected.set(false);
    this.reconnecting.set(false);
  }
}
