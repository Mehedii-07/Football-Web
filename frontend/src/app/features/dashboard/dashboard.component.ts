import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Chart, registerables } from 'chart.js';
import { Activity, Award, Calendar, Gavel, LucideAngularModule, Shield, Trophy, Users } from 'lucide-angular';
import { ApiService } from '../../core/services/api.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

Chart.register(...registerables);

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, LucideAngularModule],
  template: `
    <div class="space-y-6">
      <!-- Page Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl font-bold tracking-wide uppercase text-white">
            Command <span class="text-emerald-400">Dashboard</span>
          </h1>
          <p class="text-sm text-slate-400">
            Live database telemetry for {{ ctx.activeTournament() ? ctx.activeTournament()!.name : 'your tournaments' }}
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <a routerLink="/live-auction" class="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase tracking-wider transition-colors">
            Open Live Auction
          </a>
          <a routerLink="/card-studio" class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-semibold text-xs uppercase tracking-wider transition-colors">
            Card Studio
          </a>
        </div>
      </div>

      @if (loading()) {
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          @for (n of [1,2,3,4,5,6,7,8,9,10]; track n) {
            <div class="h-24 rounded-2xl bg-slate-900/70 animate-pulse border border-slate-800"></div>
          }
        </div>
      } @else if (data()) {
        <!-- 10 KPI Cards -->
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Tournaments</div>
            <div class="mt-2 font-display text-3xl font-bold text-white">{{ data().kpis.total_tournaments }}</div>
            <div class="text-[11px] text-emerald-400 mt-1">Active Platform</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Registered Players</div>
            <div class="mt-2 font-display text-3xl font-bold text-white">{{ data().kpis.total_registered_players }}</div>
            <div class="text-[11px] text-sky-400 mt-1">Card-Enabled Pool</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Participating Teams</div>
            <div class="mt-2 font-display text-3xl font-bold text-white">{{ data().kpis.total_participating_teams }}</div>
            <div class="text-[11px] text-slate-400 mt-1">Enrolled Franchises</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Auctioned Players</div>
            <div class="mt-2 font-display text-3xl font-bold text-emerald-400">{{ data().kpis.total_auctioned_players }}</div>
            <div class="text-[11px] text-slate-400 mt-1">Assigned to Squads</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Remaining Pool</div>
            <div class="mt-2 font-display text-3xl font-bold text-amber-400">{{ data().kpis.remaining_auction_players }}</div>
            <div class="text-[11px] text-slate-400 mt-1">Ready for Bidding</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Total Auction Budget</div>
            <div class="mt-2 font-display text-2xl font-bold text-amber-300">{{ formatMoney(data().kpis.total_auction_budget) }}</div>
            <div class="text-[11px] text-slate-400 mt-1">Spent: {{ formatMoney(data().kpis.total_spent_budget) }}</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Upcoming Matches</div>
            <div class="mt-2 font-display text-3xl font-bold text-sky-300">{{ data().kpis.upcoming_matches }}</div>
            <div class="text-[11px] text-slate-400 mt-1">Scheduled Fixtures</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Completed Matches</div>
            <div class="mt-2 font-display text-3xl font-bold text-emerald-300">{{ data().kpis.completed_matches }}</div>
            <div class="text-[11px] text-slate-400 mt-1">Standings Synced</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Live Matches</div>
            <div class="mt-2 font-display text-3xl font-bold text-rose-400">{{ data().kpis.live_matches }}</div>
            <div class="text-[11px] text-rose-300 mt-1">Real-Time Feed</div>
          </div>
          <div class="rounded-2xl arena-card-surface p-4">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Recent Events</div>
            <div class="mt-2 font-display text-3xl font-bold text-white">{{ data().recent_activities.length }}</div>
            <div class="text-[11px] text-slate-400 mt-1">Audit Stream</div>
          </div>
        </div>

        <!-- Charts Row -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div class="lg:col-span-8 rounded-2xl arena-card-surface p-5">
            <div class="flex items-center justify-between mb-4">
              <h2 class="font-display text-lg font-bold uppercase tracking-wider text-white">Team Budget & Points Comparison</h2>
              <span class="text-xs text-slate-400">Spent ($M) vs Remaining ($M)</span>
            </div>
            <div class="h-72">
              <canvas #teamChartCanvas></canvas>
            </div>
          </div>

          <div class="lg:col-span-4 rounded-2xl arena-card-surface p-5">
            <div class="flex items-center justify-between mb-4">
              <h2 class="font-display text-lg font-bold uppercase tracking-wider text-white">Player Pool Breakdown</h2>
              <span class="text-xs text-slate-400">By Position</span>
            </div>
            <div class="h-72 flex items-center justify-center">
              <canvas #posChartCanvas></canvas>
            </div>
          </div>
        </div>

        <!-- Lists Grid -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <!-- Top Goal Scorers -->
          <div class="rounded-2xl arena-card-surface p-5">
            <div class="flex items-center justify-between mb-4">
              <h2 class="font-display text-lg font-bold uppercase tracking-wider text-white">Top Goal Scorers</h2>
              <a routerLink="/statistics" class="text-xs text-emerald-400 hover:underline">Leaderboard</a>
            </div>
            <div class="space-y-2.5">
              @for (s of data().top_scorers; track s.player_id) {
                <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/70 border border-slate-800/80">
                  <div>
                    <div class="text-sm font-semibold text-white">{{ s.name }}</div>
                    <div class="text-xs text-slate-400">{{ s.position }} • {{ s.team_name }}</div>
                  </div>
                  <div class="text-right">
                    <div class="font-display text-xl font-bold text-emerald-400">{{ s.goals }} <span class="text-xs text-slate-400">G</span></div>
                    <div class="text-[11px] text-slate-400">{{ s.assists }} Assists</div>
                  </div>
                </div>
              } @empty {
                <div class="text-xs text-slate-500 py-6 text-center">No match goal records yet.</div>
              }
            </div>
          </div>

          <!-- Latest Auction Activity -->
          <div class="rounded-2xl arena-card-surface p-5">
            <div class="flex items-center justify-between mb-4">
              <h2 class="font-display text-lg font-bold uppercase tracking-wider text-white">Latest Auction Activity</h2>
              <a routerLink="/auction-history" class="text-xs text-emerald-400 hover:underline">History</a>
            </div>
            <div class="space-y-2.5">
              @for (a of data().latest_auction_activity; track a.id) {
                <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/70 border border-slate-800/80">
                  <div>
                    <div class="text-sm font-semibold text-white">{{ a.player_name }}</div>
                    <div class="text-xs text-slate-400">{{ a.position }} • {{ a.team_name }}</div>
                  </div>
                  <div class="text-right">
                    <span
                      class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase"
                      [ngClass]="a.final_status === 'SOLD' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'"
                    >
                      {{ a.final_status }}
                    </span>
                    <div class="text-xs font-bold text-amber-300 mt-0.5">{{ formatMoney(a.final_price) }}</div>
                  </div>
                </div>
              } @empty {
                <div class="text-xs text-slate-500 py-6 text-center">Start a live auction lot to see real-time sales.</div>
              }
            </div>
          </div>

          <!-- Upcoming & Recent Fixtures -->
          <div class="rounded-2xl arena-card-surface p-5">
            <div class="flex items-center justify-between mb-4">
              <h2 class="font-display text-lg font-bold uppercase tracking-wider text-white">Fixtures & Results</h2>
              <a routerLink="/fixtures" class="text-xs text-emerald-400 hover:underline">All Matches</a>
            </div>
            <div class="space-y-2.5">
              @for (m of data().recent_results; track m.id) {
                <div class="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800/80 flex items-center justify-between text-xs">
                  <span class="font-semibold text-white truncate w-24">{{ m.home_short }}</span>
                  <span class="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 font-display font-bold text-sm">
                    {{ m.home_score }} - {{ m.away_score }}
                  </span>
                  <span class="font-semibold text-white truncate w-24 text-right">{{ m.away_short }}</span>
                </div>
              }
              @for (m of data().upcoming_fixtures; track m.id) {
                <div class="p-2.5 rounded-xl bg-slate-900/40 border border-slate-800/60 flex items-center justify-between text-xs">
                  <span class="font-medium text-slate-300 truncate w-24">{{ m.home_short }}</span>
                  <span class="text-[11px] text-amber-400 font-mono">{{ m.match_date }} • {{ m.kickoff_time }}</span>
                  <span class="font-medium text-slate-300 truncate w-24 text-right">{{ m.away_short }}</span>
                </div>
              }
            </div>
          </div>
        </div>

        <!-- Recent Activity Log -->
        <div class="rounded-2xl arena-card-surface p-5">
          <h2 class="font-display text-lg font-bold uppercase tracking-wider text-white mb-3">Recent Platform Activity</h2>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            @for (act of data().recent_activities; track act.id) {
              <div class="p-3 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-start justify-between gap-3 text-xs">
                <div>
                  <span class="px-2 py-0.5 rounded bg-slate-800 text-emerald-400 font-mono text-[10px]">{{ act.action }}</span>
                  <p class="text-slate-200 mt-1">{{ act.summary }}</p>
                </div>
                <span class="text-[11px] text-slate-500 shrink-0">{{ act.actor_name }}</span>
              </div>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class DashboardComponent implements AfterViewInit, OnDestroy {
  private api = inject(ApiService);
  ctx = inject(TournamentContextService);
  private liveSync = inject(LiveSyncService);

  @ViewChild('teamChartCanvas') teamChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('posChartCanvas') posChartCanvas?: ElementRef<HTMLCanvasElement>;

  loading = signal(true);
  data = signal<any>(null);

  private teamChart?: Chart;
  private posChart?: Chart;

  constructor() {
    effect(() => {
      this.liveSync.syncTick();
      const tId = this.ctx.activeTournamentId();
      this.fetchOverview(tId);
    });
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.renderCharts(), 150);
  }

  ngOnDestroy(): void {
    this.teamChart?.destroy();
    this.posChart?.destroy();
  }

  fetchOverview(tournamentId: string): void {
    if (!this.data()) {
      this.loading.set(true);
    }
    this.api.get('/dashboard/overview', { tournament_id: tournamentId || undefined }).subscribe({
      next: (res) => {
        this.data.set(res);
        this.loading.set(false);
        setTimeout(() => this.renderCharts(), 60);
      },
      error: () => this.loading.set(false),
    });
  }

  renderCharts(): void {
    const d = this.data();
    if (!d) return;

    if (this.teamChartCanvas?.nativeElement) {
      this.teamChart?.destroy();
      const teams = d.team_comparison || [];
      this.teamChart = new Chart(this.teamChartCanvas.nativeElement, {
        type: 'bar',
        data: {
          labels: teams.map((t: any) => t.short_name),
          datasets: [
            {
              label: 'Spent ($M)',
              data: teams.map((t: any) => +(t.total_spent / 1_000_000).toFixed(2)),
              backgroundColor: '#10b981',
              borderRadius: 6,
            },
            {
              label: 'Remaining ($M)',
              data: teams.map((t: any) => +(t.remaining_budget / 1_000_000).toFixed(2)),
              backgroundColor: 'rgba(245, 158, 11, 0.75)',
              borderRadius: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: '#cbd5e1' } } },
          scales: {
            x: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(148,163,184,0.08)' } },
            y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(148,163,184,0.08)' } },
          },
        },
      });
    }

    if (this.posChartCanvas?.nativeElement) {
      this.posChart?.destroy();
      const posMap = d.position_distribution || {};
      const labels = Object.keys(posMap);
      const values = Object.values(posMap) as number[];
      this.posChart = new Chart(this.posChartCanvas.nativeElement, {
        type: 'doughnut',
        data: {
          labels,
          datasets: [
            {
              data: values,
              backgroundColor: ['#10b981', '#f59e0b', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#eab308', '#ef4444', '#6366f1', '#22c55e'],
              borderWidth: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: '#cbd5e1', boxWidth: 12 } } },
        },
      });
    }
  }

  formatMoney(val: number): string {
    if (!val) return '$0';
    if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
    if (val >= 1_000) return `$${Math.round(val / 1_000)}K`;
    return `$${val.toLocaleString()}`;
  }
}
