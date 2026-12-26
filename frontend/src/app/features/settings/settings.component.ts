import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="space-y-6 max-w-4xl">
      <div>
        <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
          Platform <span class="text-emerald-400">Settings</span>
        </h1>
        <p class="text-sm text-slate-400">Database persistence status (Neon / PostgreSQL), account profile, and tournament rules.</p>
      </div>

      <!-- Database Persistence & Neon Connection Diagnostics -->
      <div class="rounded-2xl arena-card-surface p-6 space-y-4 border" [ngClass]="dbStatus()?.is_persistent_postgres ? 'border-emerald-500/40' : 'border-amber-400/50'">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-display text-xl font-bold uppercase text-white">Database Storage & Neon Sync</h2>
            <p class="text-xs text-slate-400">Verifies whether live data is stored permanently in Neon / PostgreSQL across logins and restarts.</p>
          </div>
          <button (click)="refreshDbStatus()" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white">
            Refresh Status
          </button>
        </div>

        @if (dbStatus(); as ds) {
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
              <div class="text-slate-400">Active Engine</div>
              <div class="font-bold text-base mt-0.5 uppercase" [ngClass]="ds.is_persistent_postgres ? 'text-emerald-400' : 'text-amber-300'">
                {{ ds.database }}
              </div>
            </div>
            <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
              <div class="text-slate-400">Database Host</div>
              <div class="font-mono font-bold text-white mt-0.5 truncate">{{ ds.database_host }}</div>
            </div>
            <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
              <div class="text-slate-400">Tables Ready</div>
              <div class="font-bold text-base text-white mt-0.5">{{ ds.table_count }}</div>
            </div>
          </div>

          @if (ds.row_counts) {
            <div class="grid grid-cols-4 gap-2 text-xs text-center">
              <div class="p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                <div class="text-slate-400 text-[10px] uppercase">Tournaments</div>
                <div class="font-bold text-white">{{ ds.row_counts.tournaments }}</div>
              </div>
              <div class="p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                <div class="text-slate-400 text-[10px] uppercase">Teams</div>
                <div class="font-bold text-white">{{ ds.row_counts.teams }}</div>
              </div>
              <div class="p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                <div class="text-slate-400 text-[10px] uppercase">Players</div>
                <div class="font-bold text-white">{{ ds.row_counts.players }}</div>
              </div>
              <div class="p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                <div class="text-slate-400 text-[10px] uppercase">Users</div>
                <div class="font-bold text-white">{{ ds.row_counts.users }}</div>
              </div>
            </div>
          }

          @if (ds.is_persistent_postgres && !ds.env_var_configured) {
            <div class="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs text-amber-200">
              <b>Cloud Persistence Reminder:</b> Live backend is currently writing to <b>{{ ds.database_host }}</b>, but <code>DATABASE_URL</code> is not yet set in Render's Environment Variables. Add <code>DATABASE_URL</code> in Render Dashboard so Render restarts keep saving to Neon.
            </div>
          }

          @if (!ds.is_persistent_postgres) {
            <div class="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 space-y-2">
              <div class="font-bold text-rose-300 uppercase">Why Neon Shows 0 Tables & Data Resets on Future Login:</div>
              <p>
                Your backend is currently running on a temporary local SQLite file because <b>DATABASE_URL</b> is not set in <b>Render → Environment Variables</b> (or local <code>backend/.env</code>). Setting Neon on Vercel alone does not connect Render's Python API!
              </p>
              <ol class="list-decimal list-inside space-y-1 text-slate-200">
                <li>Copy your connection string from Neon (click <b>Connect</b> in Neon dashboard).</li>
                <li>Paste it below to verify & create all tables inside Neon right now.</li>
                <li>Paste that same string as <code>DATABASE_URL</code> inside <b>Render Dashboard → Environment Variables → Save Changes</b>.</li>
              </ol>
            </div>
          } @else {
            <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300">
              Connected to persistent PostgreSQL at <b>{{ ds.database_host }}</b>. All tournaments, teams, players, cards, and media survive restarts and logins.
            </div>
          }
        }

        @if (auth.isSuperAdmin()) {
          <div class="pt-2 border-t border-slate-800 space-y-2.5">
            <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300">
              Initialize & Verify Neon Connection String
            </label>
            <div class="flex flex-col sm:flex-row gap-2">
              <input
                [(ngModel)]="neonUrlInput"
                type="password"
                placeholder="postgresql://neondb_owner:...@ep-xxx.neon.tech/neondb?sslmode=require"
                class="flex-1 px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white"
              />
              <button
                (click)="initializeNeon()"
                [disabled]="neonBusy() || !neonUrlInput.trim()"
                class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase disabled:opacity-40 shrink-0"
              >
                {{ neonBusy() ? 'Connecting to Neon...' : 'Push Tables to Neon' }}
              </button>
            </div>
            @if (neonResult()) {
              <div
                class="px-3.5 py-2.5 rounded-xl border text-xs"
                [ngClass]="neonResult()?.ok ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200' : 'bg-rose-500/15 border-rose-500/40 text-rose-200'"
              >
                {{ neonResult()?.message }}
              </div>
            }
          </div>
        }
      </div>

      <div class="rounded-2xl arena-card-surface p-6 space-y-4">
        <h2 class="font-display text-xl font-bold uppercase text-white">User Profile</h2>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
            <div class="text-xs text-slate-400">Full Name</div>
            <div class="font-bold text-white mt-0.5">{{ auth.currentUser()?.full_name }}</div>
          </div>
          <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
            <div class="text-xs text-slate-400">Email</div>
            <div class="font-bold text-white mt-0.5">{{ auth.currentUser()?.email }}</div>
          </div>
          <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
            <div class="text-xs text-slate-400">Role</div>
            <div class="font-bold text-emerald-400 mt-0.5">{{ auth.currentUser()?.role?.display_name }}</div>
          </div>
        </div>
      </div>

      <div class="rounded-2xl arena-card-surface p-6 space-y-4">
        <h2 class="font-display text-xl font-bold uppercase text-white">Appearance Accent</h2>
        <div class="flex flex-wrap gap-3">
          <button
            (click)="ctx.setTheme('emerald')"
            class="px-4 py-2.5 rounded-xl border text-xs font-bold"
            [ngClass]="ctx.accentTheme() === 'emerald' ? 'bg-emerald-500 text-slate-950 border-emerald-400' : 'bg-slate-900 text-slate-300 border-slate-700'"
          >
            Pitch Emerald
          </button>
          <button
            (click)="ctx.setTheme('gold')"
            class="px-4 py-2.5 rounded-xl border text-xs font-bold"
            [ngClass]="ctx.accentTheme() === 'gold' ? 'bg-amber-500 text-slate-950 border-amber-400' : 'bg-slate-900 text-slate-300 border-slate-700'"
          >
            Championship Gold
          </button>
          <button
            (click)="ctx.setTheme('crimson')"
            class="px-4 py-2.5 rounded-xl border text-xs font-bold"
            [ngClass]="ctx.accentTheme() === 'crimson' ? 'bg-rose-500 text-white border-rose-400' : 'bg-slate-900 text-slate-300 border-slate-700'"
          >
            Matchday Crimson
          </button>
        </div>
      </div>

      @if (ctx.activeTournament(); as t) {
        <div class="rounded-2xl arena-card-surface p-6 space-y-3">
          <h2 class="font-display text-xl font-bold uppercase text-white">Active Tournament Rules</h2>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800"><div class="text-slate-400">Format</div><div class="font-bold text-white mt-0.5">{{ t.format }}</div></div>
            <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800"><div class="text-slate-400">Squad Limit</div><div class="font-bold text-white mt-0.5">{{ t.squad_size }} Players</div></div>
            <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800"><div class="text-slate-400">Team Budget</div><div class="font-bold text-amber-300 mt-0.5">\${{ t.auction_budget.toLocaleString() }}</div></div>
            <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800"><div class="text-slate-400">Head-to-Head</div><div class="font-bold text-emerald-400 mt-0.5">{{ t.head_to_head_tiebreaker ? 'Enabled' : 'Disabled' }}</div></div>
          </div>
        </div>
      }
    </div>
  `,
})
export class SettingsComponent implements OnInit {
  private api = inject(ApiService);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);

  dbStatus = signal<any>(null);
  neonUrlInput = '';
  neonBusy = signal(false);
  neonResult = signal<{ ok: boolean; message: string } | null>(null);

  ngOnInit(): void {
    this.refreshDbStatus();
  }

  refreshDbStatus(): void {
    this.api.get('/system/status').subscribe({
      next: (s) => this.dbStatus.set(s),
    });
  }

  initializeNeon(): void {
    this.neonBusy.set(true);
    this.neonResult.set(null);
    this.api.post<any>('/system/initialize-neon', { database_url: this.neonUrlInput.trim() }).subscribe({
      next: (res) => {
        this.neonBusy.set(false);
        this.neonResult.set({ ok: true, message: res.message });
        this.refreshDbStatus();
      },
      error: (err) => {
        this.neonBusy.set(false);
        this.neonResult.set({ ok: false, message: err?.error?.detail || 'Failed to connect to Neon.' });
      },
    });
  }
}
