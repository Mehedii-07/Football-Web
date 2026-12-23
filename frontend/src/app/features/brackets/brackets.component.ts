import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-brackets',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
            Knockout <span class="text-amber-400">Brackets</span>
          </h1>
          <p class="text-sm text-slate-400">Interactive championship bracket with automatic winner advancement.</p>
        </div>
        @if (auth.isAdmin()) {
          <button (click)="generate()" class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase">
            Generate Bracket from Standings
          </button>
        }
      </div>

      @if (rounds().length > 0) {
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          @for (round of rounds(); track round.name) {
            <div class="space-y-4">
              <div class="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold uppercase tracking-wider text-emerald-400 text-center">
                {{ round.name.replace('_', ' ') }}
              </div>
              @for (b of round.items; track b.id) {
                <div class="rounded-2xl arena-card-surface p-4 space-y-2 border-l-4 border-emerald-500">
                  <div class="flex items-center justify-between text-xs text-slate-400">
                    <span>Slot #{{ b.slot_number }}</span>
                    <span class="uppercase font-bold text-[10px]">{{ b.match_status }}</span>
                  </div>
                  <div
                    class="p-2.5 rounded-xl bg-slate-900/80 flex items-center justify-between text-sm"
                    [class.ring-1]="b.winner_team_id && b.winner_team_id === b.home_team_id"
                    [class.ring-emerald-400]="b.winner_team_id && b.winner_team_id === b.home_team_id"
                  >
                    <span class="font-semibold text-white truncate">{{ b.home_team_name }}</span>
                    <span class="font-display font-bold text-lg text-amber-300">{{ b.home_score }}</span>
                  </div>
                  <div
                    class="p-2.5 rounded-xl bg-slate-900/80 flex items-center justify-between text-sm"
                    [class.ring-1]="b.winner_team_id && b.winner_team_id === b.away_team_id"
                    [class.ring-emerald-400]="b.winner_team_id && b.winner_team_id === b.away_team_id"
                  >
                    <span class="font-semibold text-white truncate">{{ b.away_team_name }}</span>
                    <span class="font-display font-bold text-lg text-amber-300">{{ b.away_score }}</span>
                  </div>
                  @if (b.winner_team_name) {
                    <div class="text-[11px] font-bold text-emerald-400 text-center pt-1">
                      Winner: {{ b.winner_team_name }}
                    </div>
                  }
                </div>
              }
            </div>
          }
        </div>
      } @else {
        <div class="rounded-2xl arena-card-surface py-14 text-center text-sm text-slate-400">
          No knockout brackets generated yet. Complete group/league matches and click "Generate Bracket from Standings".
        </div>
      }
    </div>
  `,
})
export class BracketsComponent {
  private api = inject(ApiService);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);
  private liveSync = inject(LiveSyncService);

  brackets = signal<any[]>([]);

  rounds = computed(() => {
    const groups: Record<string, any[]> = {};
    for (const b of this.brackets()) {
      if (!groups[b.round_name]) groups[b.round_name] = [];
      groups[b.round_name].push(b);
    }
    return Object.entries(groups).map(([name, items]) => ({ name, items }));
  });

  constructor() {
    effect(() => {
      this.liveSync.matchesTick();
      const tId = this.ctx.activeTournamentId();
      if (tId) this.load(tId);
    });
  }

  load(tId: string): void {
    this.api.get<any[]>(`/brackets/${tId}`).subscribe((res) => this.brackets.set(res));
  }

  generate(): void {
    const tId = this.ctx.activeTournamentId();
    this.api.post<any[]>(`/brackets/${tId}/generate`, {}).subscribe((res) => this.brackets.set(res));
  }
}
