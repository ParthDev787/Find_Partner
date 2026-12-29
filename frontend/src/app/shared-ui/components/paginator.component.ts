import { Component, computed, input, output } from '@angular/core';

@Component({
  selector: 'app-paginator',
  standalone: true,
  template: `
    @if (totalPages() > 1) {
      <div class="flex items-center justify-between gap-3 py-3">
        <span class="text-xs opacity-70">Page {{ page() }} of {{ totalPages() }} ({{ totalCount() }} items)</span>
        <div class="join">
          <button type="button" class="join-item btn btn-sm" [disabled]="page() <= 1" (click)="pageChange.emit(page() - 1)">«</button>
          <button type="button" class="join-item btn btn-sm btn-active">{{ page() }}</button>
          <button type="button" class="join-item btn btn-sm" [disabled]="page() >= totalPages()" (click)="pageChange.emit(page() + 1)">»</button>
        </div>
      </div>
    }
  `
})
export class PaginatorComponent {
  readonly page = input.required<number>();
  readonly pageSize = input.required<number>();
  readonly totalCount = input.required<number>();
  readonly pageChange = output<number>();
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalCount() / Math.max(1, this.pageSize()))));
}
