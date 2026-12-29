import { Component, HostListener, input, output, signal } from '@angular/core';
import { DiscoveryCardDto } from '../../../core/models/api.models';
import { ProfileCardComponent } from '../../../shared-ui/components/profile-card.component';

export type SwipeActionType = 'Like' | 'SuperLike' | 'Pass';

@Component({
  selector: 'app-swipe-deck',
  standalone: true,
  imports: [ProfileCardComponent],
  template: `
    <div class="deck-stage relative mx-auto">
      @for (card of visibleCardsReversed(); track card.encryptedUserId; let revIdx = $index) {
        @let stackIndex = visibleCards().length - 1 - revIdx;
        @if (stackIndex === 0) {
          <div class="deck-card deck-card-top relative"
               [class.dragging]="isDragging()"
               [style.transform]="getTopCardTransform()"
               (pointerdown)="onPointerDown($event)">

            @if (likeOpacity() > 0.04) {
              <div class="swipe-overlay overlay-like" [style.opacity]="likeOpacity()">
                <div class="swipe-badge badge-like" [style.transform]="getBadgeTransform(likeOpacity())">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="size-12 drop-shadow">
                    <path d="m11.645 20.91-.007-.003-.022-.012a15.247 15.247 0 0 1-.383-.218 25.18 25.18 0 0 1-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0 1 12 5.052 5.5 5.5 0 0 1 16.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 0 1-4.244 3.17 15.247 15.247 0 0 1-.383.219l-.022.012-.007.004-.003.001a.752.752 0 0 1-.704 0l-.003-.001Z" />
                  </svg>
                  <span class="badge-label">Love it</span>
                </div>
              </div>
            }
            @if (nopeOpacity() > 0.04) {
              <div class="swipe-overlay overlay-nope" [style.opacity]="nopeOpacity()">
                <div class="swipe-badge badge-nope" [style.transform]="getBadgeTransform(nopeOpacity())">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.8" stroke="currentColor" class="size-12 drop-shadow-sm">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
                  </svg>
                  <span class="badge-label">Pass</span>
                </div>
              </div>
            }
            @if (superLikeOpacity() > 0.04) {
              <div class="swipe-overlay overlay-super" [style.opacity]="superLikeOpacity()">
                <div class="swipe-badge badge-super" [style.transform]="getBadgeTransform(superLikeOpacity())">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="size-12 drop-shadow">
                    <path fill-rule="evenodd" d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z" clip-rule="evenodd" />
                  </svg>
                  <span class="badge-label">Super</span>
                </div>
              </div>
            }

            <app-profile-card [card]="card" [showActions]="false" />
          </div>
        } @else {
          <div class="deck-card deck-card-back absolute top-0 left-0 w-full"
               [style.z-index]="3 - stackIndex"
               [style.opacity]="stackIndex === 1 ? 0.92 : 0.78"
               [style.transform]="getBackCardTransform(stackIndex)">
            <app-profile-card [card]="card" [showActions]="false" />
          </div>
        }
      }
    </div>

    <p class="text-center text-xs opacity-65 mt-3">
      Drag card <strong>left (Pass)</strong>, <strong>right (Like)</strong>, or <strong>up (Super Like)</strong> — or use arrow keys / buttons below
    </p>

    <div class="flex justify-center items-center gap-3.5 sm:gap-4 mt-3 sm:mt-4">
      <button type="button"
              (click)="triggerSwipe('Pass')"
              title="Pass (Swipe Left / ←)"
              aria-label="Pass"
              class="btn rounded-2xl bg-base-100/90 backdrop-blur-md border-2 border-base-content shadow-[3px_3px_0_var(--color-base-content)] hover:-translate-y-0.5 hover:shadow-[4px_4px_0_var(--color-base-content)] active:translate-y-0.5 active:shadow-none transition-all w-14 h-14 sm:w-16 sm:h-16 p-0">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.8" stroke="currentColor" class="size-6 sm:size-7 text-base-content">
          <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
        </svg>
      </button>

      <button type="button"
              (click)="triggerSwipe('SuperLike')"
              title="Super Like (Swipe Up / ↑)"
              aria-label="Super Like"
              class="btn rounded-2xl bg-accent text-accent-content border-2 border-base-content shadow-[3px_3px_0_var(--color-base-content)] hover:-translate-y-0.5 hover:shadow-[4px_4px_0_var(--color-base-content)] active:translate-y-0.5 active:shadow-none transition-all w-12 h-12 sm:w-14 sm:h-14 p-0">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="size-5 sm:size-6">
          <path fill-rule="evenodd" d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z" clip-rule="evenodd" />
        </svg>
      </button>

      <button type="button"
              (click)="triggerSwipe('Like')"
              title="Like (Swipe Right / →)"
              aria-label="Like"
              class="btn rounded-2xl bg-primary text-primary-content border-2 border-base-content shadow-[3px_3px_0_var(--color-base-content)] hover:-translate-y-0.5 hover:shadow-[4px_4px_0_var(--color-base-content)] active:translate-y-0.5 active:shadow-none transition-all w-14 h-14 sm:w-16 sm:h-16 p-0">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="size-6 sm:size-7">
          <path d="m11.645 20.91-.007-.003-.022-.012a15.247 15.247 0 0 1-.383-.218 25.18 25.18 0 0 1-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0 1 12 5.052 5.5 5.5 0 0 1 16.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 0 1-4.244 3.17 15.247 15.247 0 0 1-.383.219l-.022.012-.007.004-.003.001a.752.752 0 0 1-.704 0l-.003-.001Z" />
        </svg>
      </button>
    </div>
  `,
  styles: [`
    .deck-stage {
      width: 100%;
      max-width: 440px;
      padding-right: 12px;
      padding-left: 2px;
      padding-bottom: 12px;
    }

    @media (max-width: 480px) {
      .deck-stage {
        padding-right: 8px;
        padding-left: 2px;
      }
    }

    .deck-card {
      transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.25s ease;
      will-change: transform;
    }

    .deck-card-top {
      z-index: 3;
      cursor: grab;
      touch-action: none;
      user-select: none;
    }

    .deck-card-top.dragging {
      cursor: grabbing;
      transition: none;
    }

    .deck-card-back {
      pointer-events: none;
      filter: saturate(0.92);
    }

    .swipe-overlay {
      position: absolute;
      inset: 0;
      z-index: 30;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 1rem;
      pointer-events: none;
    }

    .overlay-like {
      background: linear-gradient(135deg, rgba(225, 29, 72, 0.34), rgba(236, 72, 153, 0.22));
    }

    .overlay-nope {
      background: radial-gradient(circle at center, rgba(255, 255, 255, 0.14) 0%, rgba(255, 68, 88, 0.24) 100%);
    }

    .overlay-super {
      background: linear-gradient(135deg, rgba(139, 92, 246, 0.38), rgba(236, 72, 153, 0.26));
    }

    .swipe-badge {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: 118px;
      height: 118px;
      border-radius: 9999px;
      color: #ffffff;
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.28);
      border: 2px solid rgba(255, 255, 255, 0.65);
    }

    .badge-like {
      background: linear-gradient(145deg, rgba(225, 29, 72, 0.92), rgba(236, 72, 153, 0.9));
    }

    .badge-nope {
      background: rgba(255, 255, 255, 0.92);
      color: #ff4458;
      border: 3px solid rgba(255, 68, 88, 0.9);
      box-shadow: 0 18px 42px rgba(255, 68, 88, 0.34), 0 4px 12px rgba(0, 0, 0, 0.14);
    }

    .badge-super {
      background: linear-gradient(145deg, rgba(124, 58, 237, 0.94), rgba(236, 72, 153, 0.9));
    }

    .badge-label {
      font-size: 0.7rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.14em;
      margin-top: 2px;
    }
  `]
})
export class SwipeDeckComponent {
  readonly cards = input.required<DiscoveryCardDto[]>();
  readonly swiped = output<SwipeActionType>();

  readonly isDragging = signal(false);
  readonly isAnimatingOut = signal(false);
  readonly dragX = signal(0);
  readonly dragY = signal(0);

  private startX = 0;
  private startY = 0;
  private activePointerId: number | null = null;

  visibleCards(): DiscoveryCardDto[] {
    return this.cards().slice(0, 3);
  }

  visibleCardsReversed(): DiscoveryCardDto[] {
    return this.visibleCards().slice().reverse();
  }

  likeOpacity(): number {
    return Math.min(1, Math.max(0, (this.dragX() - 25) / 85));
  }

  nopeOpacity(): number {
    return Math.min(1, Math.max(0, (-this.dragX() - 25) / 85));
  }

  superLikeOpacity(): number {
    if (Math.abs(this.dragX()) > 70) return 0;
    return Math.min(1, Math.max(0, (-this.dragY() - 35) / 75));
  }

  getBadgeTransform(opacity: number): string {
    const scale = 0.78 + opacity * 0.24;
    return `scale(${scale.toFixed(3)})`;
  }

  getTopCardTransform(): string {
    const x = this.dragX();
    const y = this.dragY();
    const rotate = x * 0.055;
    return `translate3d(${x}px, ${y}px, 0) rotate(${rotate}deg)`;
  }

  getBackCardTransform(index: number): string {
    const pull = Math.min(1, Math.hypot(this.dragX(), this.dragY()) / 140);
    if (index === 1) {
      const tx = 10 * (1 - pull);
      const ty = 6 * (1 - pull);
      const rot = 2.6 * (1 - pull);
      const scale = 0.97 + 0.03 * pull;
      return `translate3d(${tx}px, ${ty}px, 0) rotate(${rot}deg) scale(${scale})`;
    }
    const tx = 20 * (1 - pull * 0.5);
    const ty = 12 * (1 - pull * 0.5);
    const rot = 5 * (1 - pull * 0.5);
    const scale = 0.94 + 0.03 * pull;
    return `translate3d(${tx}px, ${ty}px, 0) rotate(${rot}deg) scale(${scale})`;
  }

  onPointerDown(event: PointerEvent): void {
    if (this.isAnimatingOut() || !this.cards().length) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;

    this.activePointerId = event.pointerId;
    this.isDragging.set(true);
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.dragX.set(0);
    this.dragY.set(0);
  }

  @HostListener('window:pointermove', ['$event'])
  onPointerMove(event: PointerEvent): void {
    if (!this.isDragging() || event.pointerId !== this.activePointerId) return;
    this.dragX.set(event.clientX - this.startX);
    this.dragY.set((event.clientY - this.startY) * 0.55);
  }

  @HostListener('window:pointerup', ['$event'])
  @HostListener('window:pointercancel', ['$event'])
  onPointerUp(event: PointerEvent): void {
    if (!this.isDragging() || event.pointerId !== this.activePointerId) return;
    this.isDragging.set(false);
    this.activePointerId = null;

    const x = this.dragX();
    const y = this.dragY();

    if (x >= 105) {
      this.commitSwipe('Like');
    } else if (x <= -105) {
      this.commitSwipe('Pass');
    } else if (y <= -105 && Math.abs(x) < 85) {
      this.commitSwipe('SuperLike');
    } else {
      this.dragX.set(0);
      this.dragY.set(0);
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (this.isAnimatingOut() || !this.cards().length) return;

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.commitSwipe('Like');
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.commitSwipe('Pass');
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.commitSwipe('SuperLike');
    }
  }

  triggerSwipe(action: SwipeActionType): void {
    if (this.isAnimatingOut() || !this.cards().length) return;
    this.commitSwipe(action);
  }

  private commitSwipe(action: SwipeActionType): void {
    this.isAnimatingOut.set(true);
    this.isDragging.set(false);

    if (action === 'Like') {
      this.dragX.set(520);
      this.dragY.set(30);
    } else if (action === 'Pass') {
      this.dragX.set(-520);
      this.dragY.set(30);
    } else {
      this.dragX.set(0);
      this.dragY.set(-480);
    }

    setTimeout(() => {
      this.dragX.set(0);
      this.dragY.set(0);
      this.isAnimatingOut.set(false);
      this.swiped.emit(action);
    }, 240);
  }
}
