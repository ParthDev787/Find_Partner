import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription, firstValueFrom } from 'rxjs';
import { ApiEndpoints } from '../../core/api-client/api-endpoints';
import { PagedResult } from '../../core/api-client/api-result.model';
import { PortalApiService } from '../../core/api-client/portal-api.service';
import { AuthStore } from '../../core/auth/auth.store';
import { ChatMessageDto, ConversationSummaryDto } from '../../core/models/api.models';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { CryptoService } from '../../core/services/crypto.service';
import { MemberActivityService } from '../../core/services/member-activity.service';
import { RealtimeService } from '../../core/services/realtime.service';
import { ToastService } from '../../core/services/toast.service';
import { resolveMemberAvatar } from '../../core/utils/avatar-fallback';

interface DisplayChatMessage extends ChatMessageDto {
  displayText: string;
  verificationStatus: 'verified' | 'unencrypted' | 'tampered';
}

@Component({
  selector: 'app-chat-inbox',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="max-w-6xl mx-auto w-full grid grid-cols-1 md:grid-cols-3 gap-4 h-[calc(100vh-9.5rem)] md:h-full md:min-h-0">
      <!-- Conversations List (hidden on mobile when a conversation is open) -->
      <div class="card bg-base-100 border border-base-300 shadow overflow-hidden flex flex-col"
           [class.hidden]="!!selected()"
           [class.md:flex]="true">
        <div class="p-3 border-b border-base-300 font-bold flex justify-between items-center shrink-0">
          <span>Conversations</span>
          <span class="badge badge-primary badge-sm">{{ conversations().length }}</span>
        </div>
        <div class="overflow-y-auto flex-1 divide-y divide-base-200 sleek-scroll">
          @for (c of conversations(); track c.encryptedConversationId) {
            <button type="button"
                    class="w-full text-left p-3 hover:bg-base-200 flex items-center gap-3 transition"
                    [class.bg-base-200]="selected()?.encryptedConversationId === c.encryptedConversationId"
                    (click)="selectConversation(c)">
              <div class="avatar" [class.online]="c.partnerIsOnline">
                <div class="w-11 rounded-full">
                  <img [src]="resolveAvatar(c.partnerAvatarUrl, c.partnerName, c.encryptedConversationId)" [alt]="c.partnerName" />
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

      <!-- Active Chat Panel (full-screen on mobile when selected) -->
      <div class="md:col-span-2 card bg-base-100 border border-base-300 shadow overflow-hidden flex flex-col"
           [class.hidden]="!selected()"
           [class.md:flex]="true">
        @if (selected(); as conv) {
          <div class="p-2.5 sm:p-3 border-b border-base-300 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div class="flex items-center gap-2">
              <button type="button"
                      aria-label="Back to conversations"
                      (click)="selected.set(null)"
                      class="btn btn-square btn-xs md:hidden bg-base-100 border border-base-content/30">
                ←
              </button>
              <div class="avatar" [class.online]="conv.partnerIsOnline">
                <div class="w-9 rounded-full">
                  <img [src]="resolveAvatar(conv.partnerAvatarUrl, conv.partnerName, conv.encryptedConversationId)" />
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
                <span class="text-xs font-semibold">{{ useE2ee() ? '🔒 Private Chat' : '🔓 Standard' }}</span>
                <input type="checkbox" class="toggle toggle-success toggle-xs"
                       [checked]="useE2ee()" (change)="useE2ee.set(!useE2ee())" />
              </label>
              <button type="button" class="btn btn-outline btn-xs rounded-lg text-base-content hover:bg-warning hover:text-warning-content" (click)="reportPartner(conv)">Report</button>
              <button type="button" class="btn btn-outline btn-xs rounded-lg text-error hover:bg-error hover:text-error-content" (click)="blockPartner(conv)">Block</button>
            </div>
          </div>

          <div #messageScroll class="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 bg-base-200/40 sleek-scroll">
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
                      {{ m.verificationStatus === 'verified' ? '🔒 Encrypted' : '🔒' }}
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

          <form class="p-3 border-t border-base-300 flex gap-2 shrink-0" (ngSubmit)="send()">
            <input class="input input-bordered input-sm flex-1 min-w-0"
                   [(ngModel)]="draft" name="draft"
                   (input)="onTyping()"
                   [placeholder]="useE2ee() ? 'Write a private message...' : 'Write a message...'" />
            <button type="submit" class="btn btn-primary btn-sm shrink-0" [disabled]="!draft.trim()">
              {{ sending() ? 'Sending...' : 'Send' }}
            </button>
          </form>
        } @else {
          <div class="flex-1 flex items-center justify-center opacity-60 text-sm p-8">
            Select a conversation to start chatting.
          </div>
        }
      </div>
    </div>

    <!-- Report User Modal -->
    @if (reportTarget(); as target) {
      <div class="modal modal-open z-50" (click)="closeReportModal()">
        <div class="modal-box max-w-md space-y-4" (click)="$event.stopPropagation()">
          <div class="flex items-start justify-between gap-3">
            <div>
              <h3 class="font-extrabold text-lg">Report {{ target.partnerName }}</h3>
              <p class="text-xs opacity-70 mt-0.5">Select what issue occurred. Our safety team will review this privately.</p>
            </div>
            <button type="button" class="btn btn-sm btn-circle btn-ghost" (click)="closeReportModal()">✕</button>
          </div>

          <form class="space-y-3" (ngSubmit)="submitChatReport()">
            <div>
              <label class="label py-1"><span class="label-text text-xs font-bold">What is the issue?</span></label>
              <select class="select select-bordered select-sm w-full"
                      [(ngModel)]="reportForm.category" name="reportCategory" required>
                @for (cat of reportCategories; track cat.value) {
                  <option [value]="cat.value">{{ cat.label }}</option>
                }
              </select>
            </div>

            @if (reportForm.category === 'Other') {
              <div>
                <label class="label py-1">
                  <span class="label-text text-xs font-bold">Specify the issue <span class="text-error">*</span></span>
                </label>
                <input class="input input-bordered input-sm w-full"
                       [(ngModel)]="reportForm.otherIssue" name="otherIssue"
                       placeholder="e.g. Underage profile, offensive bio, external links..."
                       maxlength="120" required />
              </div>
            }

            <div>
              <label class="label py-1">
                <span class="label-text text-xs font-bold">
                  Description @if (reportForm.category === 'Other') { <span class="text-error">*</span> } @else { <span class="opacity-60 font-normal">(optional)</span> }
                </span>
              </label>
              <textarea class="textarea textarea-bordered w-full h-24 text-sm"
                        [(ngModel)]="reportForm.details" name="reportDetails"
                        placeholder="Describe what happened so moderators can review accurately..."
                        maxlength="1000"
                        [required]="reportForm.category === 'Other'"></textarea>
            </div>

            @if (reportError()) {
              <p class="text-xs font-semibold text-error">{{ reportError() }}</p>
            }

            <div class="modal-action pt-1">
              <button type="button" class="btn btn-ghost btn-sm" [disabled]="submittingReport()" (click)="closeReportModal()">
                Cancel
              </button>
              <button type="submit" class="btn btn-warning btn-sm" [disabled]="submittingReport()">
                {{ submittingReport() ? 'Submitting...' : 'Submit Report' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    }
  `
})
export class ChatInboxComponent implements OnInit, OnDestroy {
  private readonly api = inject(PortalApiService);
  private readonly auth = inject(AuthStore);
  private readonly crypto = inject(CryptoService);
  private readonly realtime = inject(RealtimeService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly activity = inject(MemberActivityService);

  readonly conversations = signal<ConversationSummaryDto[]>([]);
  readonly selected = signal<ConversationSummaryDto | null>(null);
  readonly messages = signal<DisplayChatMessage[]>([]);
  readonly useE2ee = signal(true);
  readonly sending = signal(false);
  readonly partnerTyping = signal(false);
  readonly page = signal(1);
  readonly totalMessages = signal(0);

  readonly reportTarget = signal<ConversationSummaryDto | null>(null);
  readonly submittingReport = signal(false);
  readonly reportError = signal('');

  readonly reportCategories = [
    { value: 'Harassment', label: 'Harassment or bullying' },
    { value: 'Spam', label: 'Spam or scam' },
    { value: 'FakeProfile', label: 'Fake profile / impersonation' },
    { value: 'Inappropriate', label: 'Inappropriate content' },
    { value: 'HateSpeech', label: 'Hate speech or threats' },
    { value: 'Other', label: 'Other (specify issue)' }
  ];

  reportForm = { category: 'Harassment', otherIssue: '', details: '' };

  readonly resolveAvatar = resolveMemberAvatar;

  @ViewChild('messageScroll') private messageScroll?: ElementRef<HTMLDivElement>;

  draft = '';
  private subs: Subscription[] = [];
  private typingTimeout?: ReturnType<typeof setTimeout>;
  private refreshConvsTimer?: ReturnType<typeof setTimeout>;
  private sendChain: Promise<void> = Promise.resolve();
  private inFlightSends = 0;
  private readonly seenKeys = new Set<string>();

  ngOnInit(): void {
    this.loadConversations();

    this.subs.push(
      this.realtime.message$.subscribe(async (msg) => {
        const conv = this.selected();
        const isFromActivePartner =
          !!conv &&
          msg.senderUsername.toLowerCase() === conv.partnerUsername.toLowerCase() &&
          !msg.isOwnMessage;

        if (conv && isFromActivePartner) {
          const decoded = await this.decodeMessage(msg, conv);
          this.appendUniqueMessage(decoded);
          this.scrollToBottom();
          this.api.post(ApiEndpoints.chat.read(conv.encryptedConversationId)).subscribe();
        }
        this.scheduleConversationsRefresh();
      }),
      this.realtime.typing$.subscribe((ev) => {
        const conv = this.selected();
        if (conv && ev.username.toLowerCase() === conv.partnerUsername.toLowerCase()) {
          this.partnerTyping.set(ev.isTyping);
        }
      }),
      this.realtime.read$.subscribe((ev) => {
        const conv = this.selected();
        const matchesActive =
          !!conv &&
          (!ev.readerUsername || ev.readerUsername.toLowerCase() === conv.partnerUsername.toLowerCase());
        if (matchesActive) {
          this.messages.update((list) => list.map((m) => (m.isOwnMessage ? { ...m, isRead: true } : m)));
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
    clearTimeout(this.typingTimeout);
    clearTimeout(this.refreshConvsTimer);
    const active = this.selected();
    if (active) this.realtime.leaveConversation(active.encryptedConversationId);
  }

  private scheduleConversationsRefresh(): void {
    clearTimeout(this.refreshConvsTimer);
    this.refreshConvsTimer = setTimeout(() => this.loadConversations(), 300);
  }

  private messageKey(m: ChatMessageDto): string {
    return `${m.senderUsername.toLowerCase()}|${m.sequence}|${m.sentAtUtc}|${m.ciphertext || m.body}`;
  }

  private appendUniqueMessage(m: DisplayChatMessage): void {
    const key = this.messageKey(m);
    if (this.seenKeys.has(key)) return;
    this.seenKeys.add(key);
    this.messages.update((list) => [...list, m]);
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      const el = this.messageScroll?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 0);
  }

  hasMorePages(): boolean {
    return this.messages().length < this.totalMessages();
  }

  loadConversations(): void {
    this.api.get<ConversationSummaryDto[]>(ApiEndpoints.chat.conversations).subscribe((r) => {
      if (r.success && r.data) {
        this.conversations.set(r.data);
        // On desktop show split-pane first thread automatically; on mobile show contacts list first.
        if (!this.selected() && r.data.length > 0 && window.innerWidth >= 768) {
          this.selectConversation(r.data[0]);
        }
      }
    });
  }

  selectConversation(conv: ConversationSummaryDto): void {
    const prev = this.selected();
    if (prev && prev.encryptedConversationId !== conv.encryptedConversationId) {
      this.realtime.leaveConversation(prev.encryptedConversationId);
    }
    this.selected.set(conv);
    this.partnerTyping.set(false);
    this.page.set(1);
    this.seenKeys.clear();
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
      if (prepend) {
        const fresh = decoded.filter((m) => {
          const k = this.messageKey(m);
          if (this.seenKeys.has(k)) return false;
          this.seenKeys.add(k);
          return true;
        });
        this.messages.update((existing) => [...fresh, ...existing]);
      } else {
        this.seenKeys.clear();
        decoded.forEach((m) => this.seenKeys.add(this.messageKey(m)));
        this.messages.set(decoded);
        this.scrollToBottom();
      }
      this.activity.refreshUnreadCount();
    });
  }

  onTyping(): void {
    const conv = this.selected();
    if (!conv) return;
    this.realtime.sendTyping(conv.encryptedConversationId, true);
    clearTimeout(this.typingTimeout);
    this.typingTimeout = setTimeout(() => this.realtime.sendTyping(conv.encryptedConversationId, false), 1500);
  }

  send(): void {
    const conv = this.selected();
    const text = this.draft.trim();
    if (!conv || !text) return;

    // Clear input immediately so rapid back-to-back messages never feel blocked or dropped
    this.draft = '';
    this.realtime.sendTyping(conv.encryptedConversationId, false);
    this.inFlightSends++;
    this.sending.set(true);

    // Serialize sends per client so order & E2EE sequence counters stay strictly monotonic
    this.sendChain = this.sendChain.then(async () => {
      try {
        let bodyPayload: Record<string, unknown> = { body: text, isEncrypted: false };

        if (this.useE2ee()) {
          try {
            const enc = await this.crypto.lockMessage(conv.encryptedPartnerId, conv.partnerUsername, text);
            bodyPayload = { body: '', isEncrypted: true, ...enc };
          } catch (err) {
            // Fail closed: never silently downgrade private encrypted chat to plaintext.
            this.draft = text;
            this.toast.error((err as Error).message + ' Switch off Private Chat if you want to send a standard message.');
            return;
          }
        }

        const res = await firstValueFrom(
          this.api.post<ChatMessageDto>(ApiEndpoints.chat.messages(conv.encryptedConversationId), bodyPayload)
        );
        if (!res.success || !res.data) {
          this.toast.error(res.message || 'Send failed.');
          return;
        }
        const decoded = await this.decodeMessage(res.data, conv);
        if (this.selected()?.partnerUsername.toLowerCase() === conv.partnerUsername.toLowerCase()) {
          this.appendUniqueMessage(decoded);
          this.scrollToBottom();
        }
        this.scheduleConversationsRefresh();
      } finally {
        this.inFlightSends = Math.max(0, this.inFlightSends - 1);
        this.sending.set(this.inFlightSends > 0);
      }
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
    this.reportTarget.set(conv);
    this.reportError.set('');
    this.reportForm = { category: 'Harassment', otherIssue: '', details: '' };
  }

  closeReportModal(): void {
    if (this.submittingReport()) return;
    this.reportTarget.set(null);
    this.reportError.set('');
  }

  submitChatReport(): void {
    const conv = this.reportTarget();
    if (!conv) return;

    const isOther = this.reportForm.category === 'Other';
    const otherText = this.reportForm.otherIssue.trim();
    const detailsText = this.reportForm.details.trim();

    if (isOther && !otherText) {
      this.reportError.set('Please tell us what the issue is.');
      return;
    }
    if (isOther && !detailsText) {
      this.reportError.set('Please add a short description of the issue.');
      return;
    }

    const selectedLabel =
      this.reportCategories.find((c) => c.value === this.reportForm.category)?.label || this.reportForm.category;
    const reason = isOther ? otherText : selectedLabel;

    this.reportError.set('');
    this.submittingReport.set(true);

    this.api.post(ApiEndpoints.safety.reports, {
      reportedUserToken: conv.encryptedPartnerId,
      category: this.reportForm.category,
      reason,
      details: detailsText || null
    }).subscribe((r) => {
      this.submittingReport.set(false);
      if (r.success) {
        this.toast.success('Safety report filed for moderator review.');
        this.reportTarget.set(null);
      } else {
        this.reportError.set(r.message || 'Could not submit report.');
      }
    });
  }

  private async decodeMessage(m: ChatMessageDto, conv: ConversationSummaryDto): Promise<DisplayChatMessage> {
    const myHandle = this.auth.publicHandle();
    const recipientUsername = m.isOwnMessage ? conv.partnerUsername : myHandle;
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
