import { Injectable, inject, signal } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { Subject } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiEndpoints } from '../api-client/api-endpoints';
import { AuthStore } from '../auth/auth.store';
import { ChatMessageDto } from '../models/api.models';
import { ToastService } from './toast.service';

@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly authStore = inject(AuthStore);
  private readonly toast = inject(ToastService);

  private chatHub?: signalR.HubConnection;
  private presenceHub?: signalR.HubConnection;

  readonly connected = signal(false);
  readonly message$ = new Subject<ChatMessageDto>();
  readonly typing$ = new Subject<{ encryptedConversationId: string; username: string; isTyping: boolean }>();
  readonly read$ = new Subject<{ encryptedConversationId: string; readAtUtc: string }>();
  readonly presenceChanged$ = new Subject<{ userGuid: string; online: boolean }>();

  async connect(): Promise<void> {
    const token = this.authStore.token();
    if (!token || this.connected()) return;

    const buildHub = (path: string) =>
      new signalR.HubConnectionBuilder()
        .withUrl(`${environment.websiteApiBaseUrl}${path}`, { accessTokenFactory: () => this.authStore.token() })
        .withAutomaticReconnect()
        .build();

    this.chatHub = buildHub(ApiEndpoints.chat.chatHub);
    this.presenceHub = buildHub(ApiEndpoints.chat.presenceHub);

    this.chatHub.on('ReceiveMessage', (msg: ChatMessageDto) => this.message$.next(msg));
    this.chatHub.on('TypingState', (ev) => this.typing$.next(ev));
    this.chatHub.on('MessagesRead', (ev) => this.read$.next(ev));
    this.chatHub.on('MatchRequestReceived', (n: { title: string; message: string }) =>
      this.toast.info(`${n.title}: ${n.message}`));
    this.chatHub.on('MatchCreated', (n: { title: string; message: string }) =>
      this.toast.success(`${n.title} — ${n.message}`));
    this.chatHub.on('NewMessageNotification', (n: { senderName: string; preview: string }) =>
      this.toast.info(`${n.senderName}: ${n.preview}`));

    this.presenceHub.on('UserOnline', (userGuid: string) => this.presenceChanged$.next({ userGuid, online: true }));
    this.presenceHub.on('UserOffline', (userGuid: string) => this.presenceChanged$.next({ userGuid, online: false }));

    await Promise.allSettled([this.chatHub.start(), this.presenceHub.start()]);
    this.connected.set(true);
  }

  async joinConversation(encryptedConversationId: string): Promise<void> {
    if (this.chatHub?.state === signalR.HubConnectionState.Connected) {
      await this.chatHub.invoke('JoinConversation', encryptedConversationId).catch(() => {});
    }
  }

  async sendTyping(encryptedConversationId: string, isTyping: boolean): Promise<void> {
    if (this.chatHub?.state === signalR.HubConnectionState.Connected) {
      await this.chatHub.invoke('Typing', encryptedConversationId, isTyping).catch(() => {});
    }
  }

  async disconnect(): Promise<void> {
    await Promise.allSettled([
      this.chatHub?.stop() ?? Promise.resolve(),
      this.presenceHub?.stop() ?? Promise.resolve()
    ]);
    this.chatHub = undefined;
    this.presenceHub = undefined;
    this.connected.set(false);
  }
}
