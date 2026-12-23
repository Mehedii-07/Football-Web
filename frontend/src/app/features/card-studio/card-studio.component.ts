import { CommonModule } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { API_BASE, ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';
import { PlayerCardComponent } from '../../shared/components/player-card/player-card.component';

@Component({
  selector: 'app-card-studio',
  standalone: true,
  imports: [CommonModule, FormsModule, PlayerCardComponent],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
            Player Card <span class="text-amber-400">Studio</span>
          </h1>
          <p class="text-sm text-slate-400">Automatic EA FC-inspired cards by category with high-res PNG & PDF export.</p>
        </div>
        <select
          [(ngModel)]="categoryFilter"
          class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
        >
          <option value="">All Templates</option>
          <option value="SPECIAL">Legendary (Special)</option>
          <option value="CATEGORY_A">Gold Elite (Cat A)</option>
          <option value="CATEGORY_B">Silver Pro (Cat B)</option>
          <option value="CATEGORY_C">Bronze (Cat C)</option>
          <option value="CATEGORY_D">Special Dark (Cat D)</option>
        </select>
      </div>

      @if (toast()) {
        <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">{{ toast() }}</div>
      }

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        @for (p of filteredPlayers(); track p.id) {
          <div class="rounded-2xl arena-card-surface p-4 flex flex-col items-center gap-4">
            <app-player-card [player]="p" [compact]="true"></app-player-card>
            <div class="w-full flex flex-wrap items-center justify-center gap-2 pt-1">
              <a
                [href]="apiBase + '/cards/' + p.id + '/download?fmt=png'"
                target="_blank"
                class="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs"
              >
                PNG
              </a>
              <a
                [href]="apiBase + '/cards/' + p.id + '/download?fmt=pdf'"
                target="_blank"
                class="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
              >
                PDF
              </a>
              <button
                (click)="copyShare(p)"
                class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
              >
                Share
              </button>
              @if (auth.isAdmin()) {
                <button
                  (click)="regenerate(p.id)"
                  class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-emerald-300"
                >
                  Regen
                </button>
              }
            </div>
          </div>
        } @empty {
          <div class="col-span-full rounded-2xl arena-card-surface py-14 px-6 text-center space-y-2">
            <div class="font-display text-2xl font-bold uppercase text-white">No Player Cards Created Yet</div>
            <p class="text-sm text-slate-400">
              Cards will appear automatically as soon as the Admin creates a tournament and adds players.
            </p>
          </div>
        }
      </div>
    </div>
  `,
})
export class CardStudioComponent {
  private api = inject(ApiService);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);
  private liveSync = inject(LiveSyncService);

  apiBase = API_BASE;
  players = signal<any[]>([]);
  categoryFilter = '';
  toast = signal('');

  constructor() {
    effect(() => {
      this.liveSync.playersTick();
      this.liveSync.auctionsTick();
      const tId = this.ctx.activeTournamentId();
      if (tId) {
        this.api.get<any[]>('/players', { tournament_id: tId }).subscribe((res) => this.players.set(res));
      }
    });
  }

  filteredPlayers() {
    if (!this.categoryFilter) return this.players();
    return this.players().filter((p) => p.category === this.categoryFilter);
  }

  regenerate(playerId: string): void {
    this.api.post(`/cards/${playerId}/generate`, {}).subscribe(() => {
      this.toast.set('Card regenerated and version incremented!');
    });
  }

  copyShare(p: any): void {
    const token = p.latest_card?.share_token;
    const url = token ? `${window.location.origin}/api/v1/cards/share/${token}` : window.location.href;
    navigator.clipboard?.writeText(url);
    this.toast.set(`Share link copied for ${p.full_name}!`);
  }
}
