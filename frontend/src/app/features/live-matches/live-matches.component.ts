import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { ApiService, wsUrl } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-live-matches',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
            Live Match <span class="text-rose-400">Center</span>
          </h1>
          <p class="text-sm text-slate-400">WebSocket real-time scores, goals, cards, substitutions, and automatic standings sync.</p>
        </div>
        <select
          [(ngModel)]="selectedMatchId"
          (ngModelChange)="selectMatch($event)"
          class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
        >
          @for (m of matches(); track m.id) {
            <option [value]="m.id">#{{ m.match_number }} • {{ m.home_team_short }} vs {{ m.away_team_short }} ({{ m.status }})</option>
          }
        </select>
      </div>

      @if (msg()) {
        <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">{{ msg() }}</div>
      }

      @if (activeMatch(); as m) {
        <!-- Scoreboard Hero -->
        <div class="rounded-3xl arena-card-surface p-6 text-center space-y-4">
          <div class="flex items-center justify-center gap-3 text-xs">
            <span class="px-3 py-1 rounded-full bg-slate-800 text-slate-300 font-bold uppercase">{{ m.stage }}</span>
            <span
              class="px-3 py-1 rounded-full font-bold uppercase"
              [ngClass]="m.status === 'LIVE' ? 'bg-rose-500/20 text-rose-300 animate-pulse' : m.status === 'COMPLETED' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-sky-500/20 text-sky-300'"
            >
              {{ m.status }} {{ m.status === 'LIVE' ? m.minute_elapsed + "'" : '' }}
            </span>
          </div>

          <div class="grid grid-cols-3 items-center max-w-2xl mx-auto gap-4">
            <div class="text-right">
              <div class="font-display text-2xl sm:text-3xl font-bold text-white">{{ m.home_team_name }}</div>
              <div class="text-xs text-slate-400">Home</div>
            </div>
            <div class="py-3 px-4 rounded-2xl bg-slate-950 border border-slate-800 font-display text-5xl font-bold text-amber-300">
              {{ m.home_score }} - {{ m.away_score }}
            </div>
            <div class="text-left">
              <div class="font-display text-2xl sm:text-3xl font-bold text-white">{{ m.away_team_name }}</div>
              <div class="text-xs text-slate-400">Away</div>
            </div>
          </div>

          @if (auth.isAdmin()) {
            <div class="flex flex-wrap justify-center gap-2 pt-2">
              @if (m.status === 'SCHEDULED') {
                <button (click)="setStatus('LIVE')" class="px-4 py-2 rounded-xl bg-rose-500 text-white font-bold text-xs uppercase">Kick Off (LIVE)</button>
              }
              @if (m.status === 'LIVE') {
                <button (click)="setStatus('HALFTIME')" class="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs uppercase">Half Time</button>
              }
              @if (m.status === 'HALFTIME') {
                <button (click)="setStatus('LIVE')" class="px-4 py-2 rounded-xl bg-rose-500 text-white font-bold text-xs uppercase">Resume 2nd Half</button>
              }
              @if (m.status !== 'COMPLETED') {
                <button (click)="setStatus('COMPLETED')" class="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase">
                  Full Time (Complete & Update Table)
                </button>
              }
            </div>
          }
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <!-- Record Match Event (Admin) -->
          @if (auth.isAdmin()) {
            <div class="lg:col-span-5 rounded-2xl arena-card-surface p-5 space-y-4">
              <h2 class="font-display text-xl font-bold uppercase text-white">Record Live Match Event</h2>
              <form (ngSubmit)="addEvent()" class="space-y-3 text-sm">
                <select [(ngModel)]="ev.event_type" name="type" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                  <option value="GOAL">Goal</option>
                  <option value="PENALTY">Penalty Goal</option>
                  <option value="OWN_GOAL">Own Goal</option>
                  <option value="YELLOW_CARD">Yellow Card</option>
                  <option value="RED_CARD">Red Card</option>
                  <option value="SUBSTITUTION">Substitution</option>
                  <option value="SAVE">Goalkeeper Save</option>
                  <option value="MOTM">Man of the Match</option>
                </select>

                <select [(ngModel)]="ev.team_id" name="team" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                  <option [value]="m.home_team_id">{{ m.home_team_name }}</option>
                  <option [value]="m.away_team_id">{{ m.away_team_name }}</option>
                </select>

                <select [(ngModel)]="ev.player_id" name="player" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                  <option value="">-- Select Player --</option>
                  @for (p of teamPlayers(ev.team_id); track p.id) {
                    <option [value]="p.id">{{ p.full_name }} ({{ p.position }})</option>
                  }
                </select>

                @if (ev.event_type === 'GOAL') {
                  <select [(ngModel)]="ev.assist_player_id" name="assist" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                    <option value="">-- Assist Player (Optional) --</option>
                    @for (p of teamPlayers(ev.team_id); track p.id) {
                      <option [value]="p.id">{{ p.full_name }}</option>
                    }
                  </select>
                }

                <div class="grid grid-cols-3 gap-2">
                  <input [(ngModel)]="ev.minute" name="minute" type="number" min="1" max="130" placeholder="Min" class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                  <input [(ngModel)]="ev.description" name="desc" placeholder="Notes..." class="col-span-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>

                <button type="submit" class="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase">
                  Publish Event Live
                </button>
              </form>
            </div>
          }

          <!-- Match Timeline -->
          <div [ngClass]="auth.isAdmin() ? 'lg:col-span-7' : 'lg:col-span-12'" class="rounded-2xl arena-card-surface p-5">
            <h2 class="font-display text-xl font-bold uppercase text-white mb-4">Match Event Timeline</h2>
            <div class="space-y-2.5">
              @for (e of m.events; track e.id) {
                <div class="p-3 rounded-xl bg-slate-900/75 border border-slate-800 flex items-center justify-between text-xs">
                  <div class="flex items-center gap-3">
                    <span class="px-2 py-1 rounded bg-slate-800 font-display font-bold text-amber-300">{{ e.minute }}'</span>
                    <span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-bold">{{ e.event_type.replace('_', ' ') }}</span>
                    <div>
                      <span class="font-semibold text-white">{{ e.player_name || e.team_name }}</span>
                      @if (e.assist_player_name) {
                        <span class="text-slate-400"> (Assist: {{ e.assist_player_name }})</span>
                      }
                    </div>
                  </div>
                  <span class="text-slate-400">{{ e.team_name }}</span>
                </div>
              } @empty {
                <div class="py-10 text-center text-xs text-slate-500">No events logged in this match yet.</div>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class LiveMatchesComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);
  private liveSync = inject(LiveSyncService);

  matches = signal<any[]>([]);
  players = signal<any[]>([]);
  selectedMatchId = '';
  msg = signal('');

  ev: any = { event_type: 'GOAL', team_id: '', player_id: '', assist_player_id: '', minute: 15, description: '' };
  private ws?: WebSocket;
  private currentWsTournamentId = '';

  constructor() {
    effect(() => {
      this.liveSync.matchesTick();
      const tId = this.ctx.activeTournamentId();
      if (tId) this.load(tId);
    });
  }

  ngOnInit(): void {
    const qm = this.route.snapshot.queryParamMap.get('match');
    if (qm) this.selectedMatchId = qm;
  }

  ngOnDestroy(): void {
    this.ws?.close();
  }

  load(tId: string): void {
    this.api.get<any[]>('/matches', { tournament_id: tId }).subscribe((list) => {
      this.matches.set(list);
      if (list.length > 0) {
        if (!this.selectedMatchId || !list.some((m) => m.id === this.selectedMatchId)) {
          this.selectedMatchId = list[0].id;
        }
        this.selectMatch(this.selectedMatchId);
      }
    });
    this.api.get<any[]>('/players', { tournament_id: tId }).subscribe((res) => this.players.set(res));
    this.connectWs(tId);
  }

  connectWs(tId: string): void {
    if (
      this.currentWsTournamentId === tId &&
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    this.currentWsTournamentId = tId;
    this.ws?.close();
    this.ws = new WebSocket(wsUrl(`/ws/matches/${tId}`));
    this.ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.match) {
          this.matches.update((arr) => arr.map((x) => (x.id === msg.match.id ? msg.match : x)));
        }
      } catch {
        // ignore
      }
    };
  }

  activeMatch() {
    return this.matches().find((m) => m.id === this.selectedMatchId) || null;
  }

  selectMatch(id: string): void {
    this.selectedMatchId = id;
    const m = this.activeMatch();
    if (m) {
      this.ev.team_id = m.home_team_id;
    }
  }

  teamPlayers(teamId: string) {
    return this.players().filter((p) => p.current_team_id === teamId || !p.current_team_id);
  }

  setStatus(status: string): void {
    this.api.patch(`/matches/${this.selectedMatchId}`, { status }).subscribe((updated: any) => {
      this.matches.update((arr) => arr.map((x) => (x.id === updated.id ? updated : x)));
      this.msg.set(`Match marked ${status}. Standings and player stats updated!`);
    });
  }

  addEvent(): void {
    const payload = {
      ...this.ev,
      player_id: this.ev.player_id || null,
      assist_player_id: this.ev.assist_player_id || null,
    };
    this.api.post(`/matches/${this.selectedMatchId}/events`, payload).subscribe((updated: any) => {
      this.matches.update((arr) => arr.map((x) => (x.id === updated.id ? updated : x)));
      this.msg.set('Event broadcast live!');
    });
  }
}
