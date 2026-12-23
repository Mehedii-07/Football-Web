import { CommonModule } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-auction-history',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="space-y-6">
      <div>
        <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
          Auction <span class="text-amber-400">History & Analytics</span>
        </h1>
        <p class="text-sm text-slate-400">Complete transaction logs, market analytics, and admin undo reconciliation.</p>
      </div>

      @if (msg()) {
        <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">{{ msg() }}</div>
      }

      @if (analytics()) {
        <div class="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-xs text-slate-400 uppercase">Sold Players</div>
            <div class="font-display text-3xl font-bold text-emerald-400 mt-1">{{ analytics().total_sold }}</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-xs text-slate-400 uppercase">Unsold Players</div>
            <div class="font-display text-3xl font-bold text-rose-400 mt-1">{{ analytics().total_unsold }}</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-xs text-slate-400 uppercase">Total Bids</div>
            <div class="font-display text-3xl font-bold text-white mt-1">{{ analytics().total_bids }}</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-xs text-slate-400 uppercase">Total Volume</div>
            <div class="font-display text-2xl font-bold text-amber-300 mt-1">\${{ analytics().total_volume.toLocaleString() }}</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-xs text-slate-400 uppercase">Top Signing</div>
            <div class="text-sm font-bold text-white mt-1 truncate">{{ analytics().highest_sale?.player_name || '-' }}</div>
            <div class="text-xs text-amber-400">\${{ (analytics().highest_sale?.price || 0).toLocaleString() }}</div>
          </div>
        </div>
      }

      <div class="rounded-2xl arena-card-surface overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-900/90 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <tr>
                <th class="px-4 py-3">Player</th>
                <th class="px-4 py-3">Pos / OVR</th>
                <th class="px-4 py-3">Status</th>
                <th class="px-4 py-3">Winning Team</th>
                <th class="px-4 py-3">Final Price</th>
                <th class="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/70">
              @for (r of history(); track r.id) {
                <tr>
                  <td class="px-4 py-3 font-semibold text-white">{{ r.player_name }} <span class="text-xs text-slate-400 font-mono">({{ r.player_code }})</span></td>
                  <td class="px-4 py-3 text-xs text-slate-300">{{ r.position }} • {{ r.overall_rating }}</td>
                  <td class="px-4 py-3">
                    <span
                      class="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase"
                      [ngClass]="r.final_status === 'SOLD' ? 'bg-emerald-500/20 text-emerald-300' : r.final_status === 'UNDONE' ? 'bg-slate-700 text-slate-300' : 'bg-rose-500/20 text-rose-300'"
                    >
                      {{ r.final_status }}
                    </span>
                  </td>
                  <td class="px-4 py-3 text-slate-200">{{ r.winning_team_name }}</td>
                  <td class="px-4 py-3 font-display text-lg font-bold text-amber-300">\${{ r.final_price.toLocaleString() }}</td>
                  <td class="px-4 py-3 text-right">
                    @if (auth.isAdmin() && r.final_status !== 'UNDONE') {
                      <button
                        (click)="undoResult(r.id)"
                        class="px-3 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-xs font-semibold"
                      >
                        Undo & Reconcile
                      </button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="py-10 text-center text-slate-500">No auction results recorded yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
})
export class AuctionHistoryComponent {
  private api = inject(ApiService);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);

  auctionId = signal('');
  history = signal<any[]>([]);
  analytics = signal<any>(null);
  msg = signal('');

  constructor() {
    effect(() => {
      const tId = this.ctx.activeTournamentId();
      if (tId) this.load(tId);
    });
  }

  load(tournamentId: string): void {
    this.api.get<any[]>('/auctions', { tournament_id: tournamentId }).subscribe((list) => {
      if (list.length > 0) {
        this.auctionId.set(list[0].id);
        this.fetchDetails(list[0].id);
      }
    });
  }

  fetchDetails(aId: string): void {
    this.api.get<any[]>(`/auctions/${aId}/history`).subscribe((res) => this.history.set(res));
    this.api.get<any>(`/auctions/${aId}/analytics`).subscribe((res) => this.analytics.set(res));
  }

  undoResult(resultId: string): void {
    if (!confirm('Undo this auction result? Team budget and player availability will be restored.')) return;
    this.api.post(`/auctions/${this.auctionId()}/undo/${resultId}`, {}).subscribe(() => {
      this.msg.set('Auction result undone and team budget reconciled.');
      this.fetchDetails(this.auctionId());
    });
  }
}
