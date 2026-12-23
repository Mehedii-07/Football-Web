import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="space-y-6 max-w-4xl">
      <div>
        <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
          Platform <span class="text-emerald-400">Settings</span>
        </h1>
        <p class="text-sm text-slate-400">Account profile, visual preferences, and active tournament rules.</p>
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
export class SettingsComponent {
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);
}
