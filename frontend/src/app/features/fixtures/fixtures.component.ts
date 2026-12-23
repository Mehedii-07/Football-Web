import { CommonModule } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-fixtures',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
            Match <span class="text-emerald-400">Fixtures</span>
          </h1>
          <p class="text-sm text-slate-400">Auto-generate league/group/knockout schedules or create & reschedule matches.</p>
        </div>

        @if (auth.isAdmin()) {
          <div class="flex flex-wrap gap-2">
            <select [(ngModel)]="genMode" class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white">
              <option value="AUTO">Auto (Tournament Format)</option>
              <option value="LEAGUE">League Round-Robin</option>
              <option value="GROUP">Group Stage</option>
              <option value="KNOCKOUT">Knockout Tree</option>
            </select>
            <button (click)="generateFixtures()" class="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase">
              Auto-Generate Fixtures
            </button>
            <button (click)="modalOpen.set(true)" class="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase">
              + Manual Fixture
            </button>
          </div>
        }
      </div>

      @if (msg()) {
        <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">{{ msg() }}</div>
      }

      <div class="space-y-3">
        @for (m of matches(); track m.id) {
          <div class="rounded-2xl arena-card-surface p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div class="flex items-center gap-3 text-xs text-slate-400">
              <span class="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 font-mono text-emerald-400">#{{ m.match_number }}</span>
              <div>
                <div class="font-bold text-slate-200">{{ m.stage }} • Round {{ m.round_number }}</div>
                <div>{{ m.match_date }} • {{ m.kickoff_time }} • {{ m.venue }}</div>
              </div>
            </div>

            <div class="flex items-center justify-center gap-4">
              <div class="text-right font-bold text-white w-36 truncate">{{ m.home_team_name }}</div>
              <div class="px-4 py-1.5 rounded-xl bg-slate-950 border border-slate-800 font-display text-2xl font-bold text-amber-300 min-w-[84px] text-center">
                {{ m.status === 'SCHEDULED' ? 'VS' : m.home_score + ' - ' + m.away_score }}
              </div>
              <div class="text-left font-bold text-white w-36 truncate">{{ m.away_team_name }}</div>
            </div>

            <div class="flex items-center justify-end gap-2">
              <span
                class="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase"
                [ngClass]="m.status === 'COMPLETED' ? 'bg-emerald-500/20 text-emerald-300' : m.status === 'LIVE' ? 'bg-rose-500/20 text-rose-300 animate-pulse' : m.status === 'CANCELLED' ? 'bg-slate-700 text-slate-400' : 'bg-sky-500/20 text-sky-300'"
              >
                {{ m.status }}
              </span>
              <a [routerLink]="['/live-matches']" [queryParams]="{ match: m.id }" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-emerald-300">
                Match Center
              </a>
              @if (auth.isAdmin() && m.status === 'SCHEDULED') {
                <button (click)="cancelMatch(m.id)" class="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-300 text-xs">Cancel</button>
              }
            </div>
          </div>
        } @empty {
          <div class="rounded-2xl arena-card-surface py-12 text-center text-sm text-slate-400">
            No fixtures scheduled yet. Click "Auto-Generate Fixtures" to build the schedule.
          </div>
        }
      </div>

      @if (modalOpen()) {
        <div class="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div class="w-full max-w-md rounded-2xl arena-card-surface p-6">
            <h2 class="font-display text-2xl font-bold uppercase text-white mb-4">Create Match Fixture</h2>
            <form (ngSubmit)="createMatch()" class="space-y-3 text-sm">
              <select [(ngModel)]="form.home_team_id" name="home" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                @for (t of teams(); track t.id) { <option [value]="t.id">Home: {{ t.name }}</option> }
              </select>
              <select [(ngModel)]="form.away_team_id" name="away" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                @for (t of teams(); track t.id) { <option [value]="t.id">Away: {{ t.name }}</option> }
              </select>
              <div class="grid grid-cols-2 gap-3">
                <input [(ngModel)]="form.match_date" name="date" type="date" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                <input [(ngModel)]="form.kickoff_time" name="time" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              </div>
              <input [(ngModel)]="form.venue" name="venue" placeholder="Venue" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" (click)="modalOpen.set(false)" class="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">Cancel</button>
                <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold">Create</button>
              </div>
            </form>
          </div>
        </div>
      }
    </div>
  `,
})
export class FixturesComponent {
  private api = inject(ApiService);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);
  private liveSync = inject(LiveSyncService);

  matches = signal<any[]>([]);
  teams = signal<any[]>([]);
  genMode = 'AUTO';
  modalOpen = signal(false);
  msg = signal('');

  form: any = {
    home_team_id: '',
    away_team_id: '',
    match_date: new Date().toISOString().slice(0, 10),
    kickoff_time: '19:30',
    venue: 'National Arena Stadium',
  };

  constructor() {
    effect(() => {
      this.liveSync.matchesTick();
      this.liveSync.teamsTick();
      const tId = this.ctx.activeTournamentId();
      if (tId) this.load(tId);
    });
  }

  load(tId: string): void {
    this.api.get<any[]>('/matches', { tournament_id: tId }).subscribe((res) => this.matches.set(res));
    this.api.get<any[]>('/teams', { tournament_id: tId }).subscribe((res) => {
      this.teams.set(res);
      if (res.length >= 2) {
        this.form.home_team_id = res[0].id;
        this.form.away_team_id = res[1].id;
      }
    });
  }

  generateFixtures(): void {
    this.api.post<any>('/matches/generate', {
      tournament_id: this.ctx.activeTournamentId(),
      mode: this.genMode,
    }).subscribe((res) => {
      this.msg.set(`Generated ${res.created_count} fixtures.`);
      this.load(this.ctx.activeTournamentId());
    });
  }

  createMatch(): void {
    this.api.post('/matches', { ...this.form, tournament_id: this.ctx.activeTournamentId() }).subscribe(() => {
      this.modalOpen.set(false);
      this.msg.set('Match fixture added.');
      this.load(this.ctx.activeTournamentId());
    });
  }

  cancelMatch(id: string): void {
    this.api.patch(`/matches/${id}`, { status: 'CANCELLED' }).subscribe(() => {
      this.msg.set('Match cancelled.');
      this.load(this.ctx.activeTournamentId());
    });
  }
}
