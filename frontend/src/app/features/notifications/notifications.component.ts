import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { ApiService, wsUrl } from '../../core/services/api.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="space-y-6">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
            Live <span class="text-emerald-400">Notifications</span>
          </h1>
          <p class="text-sm text-slate-400">Real-time auction, match result, and tournament alerts.</p>
        </div>
        <button (click)="markAll()" class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-emerald-300">
          Mark All Read
        </button>
      </div>

      <div class="space-y-2.5">
        @for (n of ctx.notifications(); track n.id) {
          <div
            class="rounded-2xl arena-card-surface p-4 flex items-start justify-between gap-4"
            [class.border-emerald-500/40]="!n.is_read"
          >
            <div>
              <span class="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-bold uppercase text-amber-300">{{ n.event_type }}</span>
              <h3 class="font-bold text-white mt-1">{{ n.title }}</h3>
              <p class="text-xs text-slate-300 mt-0.5">{{ n.message }}</p>
            </div>
            @if (!n.is_read) {
              <button (click)="markOne(n.id)" class="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs shrink-0">Mark Read</button>
            }
          </div>
        } @empty {
          <div class="rounded-2xl arena-card-surface py-12 text-center text-sm text-slate-500">No notifications yet.</div>
        }
      </div>
    </div>
  `,
})
export class NotificationsComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  ctx = inject(TournamentContextService);
  private ws?: WebSocket;

  ngOnInit(): void {
    this.ctx.loadNotifications();
    this.ws = new WebSocket(wsUrl('/ws/notifications'));
    this.ws.onmessage = () => this.ctx.loadNotifications();
  }

  ngOnDestroy(): void {
    this.ws?.close();
  }

  markOne(id: string): void {
    this.api.post(`/notifications/${id}/read`, {}).subscribe(() => this.ctx.loadNotifications());
  }

  markAll(): void {
    this.api.post('/notifications/read-all', {}).subscribe(() => this.ctx.loadNotifications());
  }
}
