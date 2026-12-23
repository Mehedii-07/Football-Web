import { CommonModule } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { ApiService } from '../../core/services/api.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-statistics',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="space-y-6">
      <div>
        <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
          Player <span class="text-amber-400">Leaderboards & Stats</span>
        </h1>
        <p class="text-sm text-slate-400">Golden Boot, Playmakers, Goalkeeper Clean Sheets, MOTM, and Disciplinary rankings.</p>
      </div>

      @if (stats(); as s) {
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          <!-- Golden Boot -->
          <div class="rounded-2xl arena-card-surface p-5">
            <h2 class="font-display text-lg font-bold uppercase text-amber-400 mb-3">Golden Boot (Top Scorers)</h2>
            <div class="space-y-2">
              @for (p of s.golden_boot.slice(0, 5); track p.player_id; let i = $index) {
                <div class="p-2.5 rounded-xl bg-slate-900/75 flex items-center justify-between text-xs">
                  <span><b class="text-emerald-400">#{{ i + 1 }}</b> {{ p.player_name }} <span class="text-slate-400">({{ p.team_name }})</span></span>
                  <span class="font-display text-lg font-bold text-white">{{ p.goals }}</span>
                </div>
              }
            </div>
          </div>

          <!-- Top Assists -->
          <div class="rounded-2xl arena-card-surface p-5">
            <h2 class="font-display text-lg font-bold uppercase text-sky-400 mb-3">Top Assist Providers</h2>
            <div class="space-y-2">
              @for (p of s.top_assists.slice(0, 5); track p.player_id; let i = $index) {
                <div class="p-2.5 rounded-xl bg-slate-900/75 flex items-center justify-between text-xs">
                  <span><b class="text-sky-400">#{{ i + 1 }}</b> {{ p.player_name }} <span class="text-slate-400">({{ p.team_name }})</span></span>
                  <span class="font-display text-lg font-bold text-white">{{ p.assists }}</span>
                </div>
              }
            </div>
          </div>

          <!-- Player of Tournament -->
          <div class="rounded-2xl arena-card-surface p-5">
            <h2 class="font-display text-lg font-bold uppercase text-emerald-400 mb-3">Player of the Tournament</h2>
            <div class="space-y-2">
              @for (p of s.player_of_tournament.slice(0, 5); track p.player_id; let i = $index) {
                <div class="p-2.5 rounded-xl bg-slate-900/75 flex items-center justify-between text-xs">
                  <span><b class="text-amber-400">#{{ i + 1 }}</b> {{ p.player_name }} <span class="text-slate-400">({{ p.position }})</span></span>
                  <span class="font-display text-lg font-bold text-amber-300">{{ p.rating_points.toFixed(1) }} pts</span>
                </div>
              }
            </div>
          </div>

          <!-- Best Goalkeepers -->
          <div class="rounded-2xl arena-card-surface p-5">
            <h2 class="font-display text-lg font-bold uppercase text-purple-400 mb-3">Best Goalkeepers & Clean Sheets</h2>
            <div class="space-y-2">
              @for (p of s.best_goalkeepers.slice(0, 5); track p.player_id) {
                <div class="p-2.5 rounded-xl bg-slate-900/75 flex items-center justify-between text-xs">
                  <span>{{ p.player_name }} <span class="text-slate-400">({{ p.team_name }})</span></span>
                  <span class="font-bold text-emerald-300">{{ p.clean_sheets }} CS • {{ p.saves }} Saves</span>
                </div>
              }
            </div>
          </div>

          <!-- MOTM -->
          <div class="rounded-2xl arena-card-surface p-5">
            <h2 class="font-display text-lg font-bold uppercase text-amber-300 mb-3">Most MOTM Awards</h2>
            <div class="space-y-2">
              @for (p of s.most_motm.slice(0, 5); track p.player_id) {
                <div class="p-2.5 rounded-xl bg-slate-900/75 flex items-center justify-between text-xs">
                  <span>{{ p.player_name }}</span>
                  <span class="font-bold text-amber-300">{{ p.motm_awards }}</span>
                </div>
              }
            </div>
          </div>

          <!-- Discipline -->
          <div class="rounded-2xl arena-card-surface p-5">
            <h2 class="font-display text-lg font-bold uppercase text-rose-400 mb-3">Disciplinary (Yellow / Red)</h2>
            <div class="space-y-2">
              @for (p of s.most_yellow_cards.slice(0, 5); track p.player_id) {
                <div class="p-2.5 rounded-xl bg-slate-900/75 flex items-center justify-between text-xs">
                  <span>{{ p.player_name }}</span>
                  <span class="font-bold"><span class="text-amber-400">{{ p.yellow_cards }} YC</span> • <span class="text-rose-400">{{ p.red_cards }} RC</span></span>
                </div>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class StatisticsComponent {
  private api = inject(ApiService);
  ctx = inject(TournamentContextService);
  private liveSync = inject(LiveSyncService);
  stats = signal<any>(null);

  constructor() {
    effect(() => {
      this.liveSync.matchesTick();
      const tId = this.ctx.activeTournamentId();
      if (tId) {
        this.api.get(`/statistics/${tId}`).subscribe((res) => this.stats.set(res));
      }
    });
  }
}
