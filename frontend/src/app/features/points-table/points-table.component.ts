import { CommonModule } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-points-table',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
            League <span class="text-emerald-400">Standings</span>
          </h1>
          <p class="text-sm text-slate-400">Automatically recalculated on every completed match result (W=3, D=1, L=0).</p>
        </div>

        <div class="flex flex-wrap gap-2">
          <select [(ngModel)]="selectedGroupId" (ngModelChange)="loadStandings()" class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
            <option value="">Overall Standings</option>
            @for (g of groups(); track g.id) {
              <option [value]="g.id">{{ g.name }}</option>
            }
          </select>
          @if (auth.isAdmin()) {
            <button (click)="exportFile('pdf')" class="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs">Export PDF</button>
            <button (click)="exportFile('csv')" class="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs">Export CSV</button>
          }
        </div>
      </div>

      <div class="rounded-2xl arena-card-surface overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-900/90 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <tr>
                <th class="px-4 py-3">Pos</th>
                <th class="px-4 py-3">Team</th>
                <th class="px-3 py-3 text-center">MP</th>
                <th class="px-3 py-3 text-center">W</th>
                <th class="px-3 py-3 text-center">D</th>
                <th class="px-3 py-3 text-center">L</th>
                <th class="px-3 py-3 text-center">GF</th>
                <th class="px-3 py-3 text-center">GA</th>
                <th class="px-3 py-3 text-center">GD</th>
                <th class="px-4 py-3 text-center">PTS</th>
                <th class="px-4 py-3">Form</th>
                <th class="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/70">
              @for (s of standings(); track s.id) {
                <tr class="hover:bg-slate-900/40">
                  <td class="px-4 py-3 font-display text-lg font-bold" [ngClass]="s.qualification_status === 'QUALIFIED' ? 'text-emerald-400' : 'text-slate-400'">
                    {{ s.position }}
                  </td>
                  <td class="px-4 py-3">
                    <div class="flex items-center gap-2.5">
                      <span class="w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-bold text-white" [style.background]="s.team_color">
                        {{ s.team_short }}
                      </span>
                      <div>
                        <div class="font-bold text-white">{{ s.team_name }}</div>
                        @if (s.group_name) { <div class="text-[10px] text-slate-400">{{ s.group_name }}</div> }
                      </div>
                    </div>
                  </td>
                  <td class="px-3 py-3 text-center">{{ s.played }}</td>
                  <td class="px-3 py-3 text-center text-emerald-300 font-semibold">{{ s.won }}</td>
                  <td class="px-3 py-3 text-center text-slate-300">{{ s.drawn }}</td>
                  <td class="px-3 py-3 text-center text-rose-300">{{ s.lost }}</td>
                  <td class="px-3 py-3 text-center">{{ s.goals_for }}</td>
                  <td class="px-3 py-3 text-center">{{ s.goals_against }}</td>
                  <td class="px-3 py-3 text-center font-semibold" [ngClass]="s.goal_difference >= 0 ? 'text-emerald-400' : 'text-rose-400'">
                    {{ s.goal_difference > 0 ? '+' + s.goal_difference : s.goal_difference }}
                  </td>
                  <td class="px-4 py-3 text-center font-display text-xl font-bold text-amber-300">{{ s.points }}</td>
                  <td class="px-4 py-3">
                    <div class="flex gap-1">
                      @for (ch of (s.form || '').split(''); track $index) {
                        <span
                          class="w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center"
                          [ngClass]="ch === 'W' ? 'bg-emerald-500 text-slate-950' : ch === 'D' ? 'bg-amber-400 text-slate-950' : 'bg-rose-500 text-white'"
                        >
                          {{ ch }}
                        </span>
                      }
                    </div>
                  </td>
                  <td class="px-4 py-3">
                    @if (s.qualification_status) {
                      <span
                        class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase"
                        [ngClass]="s.qualification_status === 'QUALIFIED' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'"
                      >
                        {{ s.qualification_status }}
                      </span>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
})
export class PointsTableComponent {
  private api = inject(ApiService);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);
  private liveSync = inject(LiveSyncService);

  standings = signal<any[]>([]);
  groups = signal<any[]>([]);
  selectedGroupId = '';

  constructor() {
    effect(() => {
      this.liveSync.matchesTick();
      const tId = this.ctx.activeTournamentId();
      if (tId) {
        this.api.get<any[]>(`/tournaments/${tId}/groups`).subscribe((g) => this.groups.set(g));
        this.loadStandings();
      }
    });
  }

  loadStandings(): void {
    const tId = this.ctx.activeTournamentId();
    if (!tId) return;
    this.api.get<any[]>(`/standings/${tId}`, { group_id: this.selectedGroupId || undefined }).subscribe((res) => {
      this.standings.set(res);
    });
  }

  exportFile(fmt: 'pdf' | 'csv'): void {
    const tId = this.ctx.activeTournamentId();
    this.api.downloadBlob('/reports/standings/export', { tournament_id: tId, fmt }).subscribe((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `standings.${fmt}`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }
}
