import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PagedResult } from '../../core/api-client/api-result.model';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { AuthStore } from '../../core/auth/auth.store';
import { ChatMessageDto, ConversationSummaryDto } from '../../core/models/api.models';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { CryptoService } from '../../core/services/crypto.service';
import { RealtimeService } from '../../core/services/realtime.service';
import { ToastService } from '../../core/services/toast.service';

interface DisplayChatMessage extends ChatMessageDto {
  displayText: string;
  verificationStatus: 'verified' | 'unencrypted' | 'tampered';
}

@Component({
  selector: 'app-chat-inbox',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-4 h-[calc(100vh-8.5rem)]">
      <!-- Conversations List -->
      <div class="card bg-base-100 border border-base-300 shadow overflow-hidden flex flex-col">
        <div class="p-3 border-b border-base-300 font-bold flex justify-between items-center">
          <span>Conversations</span>
          <span class="badge badge-primary badge-sm">{{ conversations().length }}</span>
        </div>
        <div class="overflow-y-auto flex-1 divide-y divide-base-200">
          @for (c of conversations(); track c.encryptedConversationId) {
            <button type="button"
                    class="w-full text-left p-3 hover:bg-base-200 flex items-center gap-3 transition"
                    [class.bg-base-200]="selected()?.encryptedConversationId === c.encryptedConversationId"
                    (click)="selectConversation(c)">
              <div class="avatar" [class.online]="c.partnerIsOnline">
                <div class="w-11 rounded-full">
                  <img [src]="c.partnerAvatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200'" [alt]="c.partnerName" />
                </div>
              </div>
              <div class="flex-1 min-w-0">
                <div class="flex justify-between items-center">
                  <span class="font-semibold text-sm truncate">{{ c.partnerName }}</span>
                  @if (c.unreadCount > 0) {
                    <span class="badge badge-primary badge-xs">{{ c.unreadCount }}</span>
                  }
                </div>
                <p class="text-xs opacity-70 truncate">{{ c.lastMessagePreview }}</p>
              </div>
            </button>
          } @empty {
            <p class="p-6 text-center text-sm opacity-70">Match with someone in Discover to start chatting!</p>
          }
        </div>
      </div>

      <!-- Active Chat Panel -->
      <div class="md:col-span-2 card bg-base-100 border border-base-300 shadow overflow-hidden flex flex-col">
        @if (selected(); as conv) {
          <div class="p-3 border-b border-base-300 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <div class="avatar" [class.online]="conv.partnerIsOnline">
                <div class="w-9 rounded-full">
                  <img [src]="conv.partnerAvatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200'" />
                </div>
              </div>
              <div>
                <div class="font-bold text-sm">{{ conv.partnerName }}</div>
                <div class="text-xs opacity-65">
                  {{ partnerTyping() ? 'typing...' : (conv.partnerIsOnline ? 'Online' : 'Offline') }}
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <label class="label cursor-pointer gap-1.5 py-0">
                <span class="text-xs font-semibold">{{ useE2ee() ? '🔒 E2EE ON' : '🔓 Standard' }}</span>
                <input type="checkbox" class="toggle toggle-success toggle-xs"
                       [checked]="useE2ee()" (change)="useE2ee.set(!useE2ee())" />
              </label>
              <button type="button" class="btn btn-ghost btn-xs text-warning" (click)="reportPartner(conv)">Report</button>
              <button type="button" class="btn btn-ghost btn-xs text-error" (click)="blockPartner(conv)">Block</button>
            </div>
          </div>

          <div class="flex-1 overflow-y-auto p-4 space-y-2.5 bg-base-200/40">
            @if (hasMorePages()) {
              <div class="text-center">
                <button type="button" class="btn btn-xs btn-ghost" (click)="loadOlder()">Load older messages</button>
              </div>
            }
            @for (m of messages(); track m.encryptedMessageId) {
              <div class="chat" [class.chat-end]="m.isOwnMessage" [class.chat-start]="!m.isOwnMessage">
                <div class="chat-header text-[11px] opacity-65 mb-0.5 flex items-center gap-1">
                  <span>{{ m.senderName }}</span>
                  @if (m.isEncrypted) {
                    <span class="badge badge-xs"
                          [class.badge-success]="m.verificationStatus === 'verified'"
                          [class.badge-error]="m.verificationStatus === 'tampered'">
                      {{ m.verificationStatus === 'verified' ? '🔒 E2EE' : '🔒' }}
                    </span>
                  }
                </div>
                <div class="chat-bubble text-sm" [class.chat-bubble-primary]="m.isOwnMessage">
                  {{ m.displayText }}
                </div>
                @if (m.isOwnMessage) {
                  <div class="chat-footer text-[10px] opacity-60">
                    {{ m.isRead ? '✓✓ Read' : '✓ Sent' }}
                  </div>
                }
              </div>
            }
          </div>

          <form class="p-3 border-t border-base-300 flex gap-2" (ngSubmit)="send()">
            <input class="input input-bordered input-sm flex-1"
                   [(ngModel)]="draft" name="draft"
                   (input)="onTyping()"
                   [placeholder]="useE2ee() ? 'Write an end-to-end encrypted message...' : 'Write a message...'" />
            <button type="submit" class="btn btn-primary btn-sm" [disabled]="sending() || !draft.trim()">
              Send
            </button>
          </form>
        } @else {
          <div class="flex-1 flex items-center justify-center opacity-60 text-sm p-8">
            Select a conversation to view real-time encrypted messages.
          </div>
        }
      </div>
    </div>
  `
})
export class ChatInboxComponent implements OnInit, OnDestroy {
  private readonly api = inject(PortalApiService);
  private readonly auth = inject(AuthStore);
  private readonly crypto = inject(CryptoService);
  private readonly realtime = inject(RealtimeService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmDialogService);

  readonly conversations = signal<ConversationSummaryDto[]>([]);
  readonly selected = signal<ConversationSummaryDto | null>(null);
  readonly messages = signal<DisplayChatMessage[]>([]);
  readonly useE2ee = signal(true);
  readonly sending = signal(false);
  readonly partnerTyping = signal(false);
  readonly page = signal(1);
  readonly totalMessages = signal(0);

  draft = '';
  private subs: Subscription[] = [];
  private typingTimeout?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    this.loadConversations();

    this.subs.push(
      this.realtime.message$.subscribe(async (msg) => {
        const conv = this.selected();
        if (conv && msg.encryptedConversationId === conv.encryptedConversationId) {
          const decoded = await this.decodeMessage(msg, conv);
          this.messages.update((list) => [...list, decoded]);
          this.api.post(ApiEndpoints.chat.read(conv.encryptedConversationId)).subscribe();
        }
        this.loadConversations();
      }),
      this.realtime.typing$.subscribe((ev) => {
        if (ev.encryptedConversationId === this.selected()?.encryptedConversationId) {
          this.partnerTyping.set(ev.isTyping);
        }
      }),
      this.realtime.read$.subscribe((ev) => {
        if (ev.encryptedConversationId === this.selected()?.encryptedConversationId) {
          this.messages.update((list) => list.map((m) => (m.isOwnMessage ? { ...m, isRead: true } : m)));
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  hasMorePages(): boolean {
    return this.messages().length < this.totalMessages();
  }

  loadConversations(): void {
    this.api.get<ConversationSummaryDto[]>(ApiEndpoints.chat.conversations).subscribe((r) => {
      if (r.success && r.data) {
        this.conversations.set(r.data);
        if (!this.selected() && r.data.length > 0) this.selectConversation(r.data[0]);
      }
    });
  }

  selectConversation(conv: ConversationSummaryDto): void {
    this.selected.set(conv);
    this.page.set(1);
    this.messages.set([]);
    this.realtime.joinConversation(conv.encryptedConversationId);
    this.fetchMessages(conv, 1, false);
  }

  loadOlder(): void {
    const conv = this.selected();
    if (!conv) return;
    const next = this.page() + 1;
    this.page.set(next);
    this.fetchMessages(conv, next, true);
  }

  private fetchMessages(conv: ConversationSummaryDto, pageNum: number, prepend: boolean): void {
    this.api.get<PagedResult<ChatMessageDto>>(ApiEndpoints.chat.messages(conv.encryptedConversationId), {
      page: pageNum,
      pageSize: 40
    }).subscribe(async (res) => {
      if (!res.success || !res.data) return;
      this.totalMessages.set(res.data.totalCount);
      const decoded = await Promise.all(res.data.items.map((m) => this.decodeMessage(m, conv)));
      this.messages.update((existing) => (prepend ? [...decoded, ...existing] : decoded));
    });
  }

  onTyping(): void {
    const conv = this.selected();
    if (!conv) return;
    this.realtime.sendTyping(conv.encryptedConversationId, true);
    clearTimeout(this.typingTimeout);
    this.typingTimeout = setTimeout(() => this.realtime.sendTyping(conv.encryptedConversationId, false), 1500);
  }

  async send(): Promise<void> {
    const conv = this.selected();
    const text = this.draft.trim();
    if (!conv || !text) return;

    this.sending.set(true);
    let bodyPayload: Record<string, unknown> = { body: text, isEncrypted: false };

    if (this.useE2ee()) {
      try {
        const enc = await this.crypto.lockMessage(conv.encryptedPartnerId, conv.partnerUsername, text);
        bodyPayload = { body: '', isEncrypted: true, ...enc };
      } catch (err) {
        this.toast.warning((err as Error).message + ' Sending standard SignalR message instead.');
      }
    }

    this.api.post<ChatMessageDto>(ApiEndpoints.chat.messages(conv.encryptedConversationId), bodyPayload)
      .subscribe(async (res) => {
        this.sending.set(false);
        if (!res.success || !res.data) {
          this.toast.error(res.message || 'Send failed.');
          return;
        }
        this.draft = '';
        this.realtime.sendTyping(conv.encryptedConversationId, false);
        const decoded = await this.decodeMessage(res.data, conv);
        this.messages.update((list) => [...list, decoded]);
        this.loadConversations();
      });
  }

  async blockPartner(conv: ConversationSummaryDto): Promise<void> {
    const ok = await this.confirm.confirm('Block User', `Block ${conv.partnerName}? You will no longer see each other.`, 'Block');
    if (!ok) return;
    this.api.post(ApiEndpoints.safety.blocks, { targetUserToken: conv.encryptedPartnerId, reason: 'Blocked from chat' })
      .subscribe((r) => {
        if (r.success) {
          this.toast.info(`${conv.partnerName} blocked.`);
          this.selected.set(null);
          this.loadConversations();
        }
      });
  }

  reportPartner(conv: ConversationSummaryDto): void {
    this.api.post(ApiEndpoints.safety.reports, {
      reportedUserToken: conv.encryptedPartnerId,
      category: 'Harassment',
      reason: 'Reported from active chat'
    }).subscribe((r) => {
      if (r.success) this.toast.success('Safety report filed for moderator review.');
      else this.toast.error(r.message || 'Could not report.');
    });
  }

  private async decodeMessage(m: ChatMessageDto, conv: ConversationSummaryDto): Promise<DisplayChatMessage> {
    const myUsername = this.auth.username();
    const recipientUsername = m.isOwnMessage ? conv.partnerUsername : myUsername;
    const dec = await this.crypto.unlockMessage({
      id: m.encryptedMessageId,
      partnerToken: conv.encryptedPartnerId,
      partnerUsername: conv.partnerUsername,
      senderUsername: m.senderUsername,
      recipientUsername,
      isEncrypted: m.isEncrypted,
      body: m.body,
      ciphertext: m.ciphertext,
      iv: m.iv,
      mac: m.mac,
      ephemeralPublicKey: m.ephemeralPublicKey,
      sequence: m.sequence
    });
    return { ...m, displayText: dec.text, verificationStatus: dec.verificationStatus };
  }
}
