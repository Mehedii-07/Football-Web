import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TournamentContextService, TournamentSummary } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-tournaments',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
            Tournament <span class="text-emerald-400">Management</span>
          </h1>
          <p class="text-sm text-slate-400">Create and configure independent leagues, budgets, and competition rules.</p>
        </div>
        @if (auth.isAdmin()) {
          <button
            (click)="openCreate()"
            class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase tracking-wider"
          >
            + New Tournament
          </button>
        }
      </div>

      @if (msg()) {
        <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">{{ msg() }}</div>
      }
      @if (errMsg()) {
        <div class="px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">{{ errMsg() }}</div>
      }

      <!-- Tournaments Grid -->
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        @for (t of ctx.tournaments(); track t.id) {
          <div
            class="rounded-2xl arena-card-surface p-5 flex flex-col justify-between transition-all"
            [class.ring-2]="ctx.activeTournamentId() === t.id"
            [class.ring-emerald-500]="ctx.activeTournamentId() === t.id"
          >
            <div>
              <div class="flex items-start justify-between gap-3">
                <div>
                  <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {{ t.format.replace('_', ' + ') }}
                  </span>
                  <h2 class="mt-2 font-display text-xl font-bold text-white">{{ t.name }}</h2>
                </div>
                <span class="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 text-[10px] font-bold uppercase">{{ t.status }}</span>
              </div>
              <p class="mt-2 text-xs text-slate-400 line-clamp-2">{{ t.description || 'Official Football Arena tournament.' }}</p>

              <div class="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                <div class="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div class="text-slate-400 text-[10px] uppercase">Venue</div>
                  <div class="font-semibold text-white truncate">{{ t.venue }}</div>
                </div>
                <div class="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div class="text-slate-400 text-[10px] uppercase">Auction Budget</div>
                  <div class="font-semibold text-amber-300">\${{ t.auction_budget.toLocaleString() }}</div>
                </div>
                <div class="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div class="text-slate-400 text-[10px] uppercase">Teams / Squad</div>
                  <div class="font-semibold text-white">{{ t.number_of_teams }} Teams • {{ t.squad_size }} Max</div>
                </div>
                <div class="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div class="text-slate-400 text-[10px] uppercase">Dates</div>
                  <div class="font-semibold text-white">{{ t.start_date }} → {{ t.end_date }}</div>
                </div>
              </div>
            </div>

            <div class="mt-5 pt-4 border-t border-slate-800 flex items-center justify-between gap-2">
              <button
                (click)="ctx.setActiveTournament(t.id)"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                [ngClass]="ctx.activeTournamentId() === t.id ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'"
              >
                {{ ctx.activeTournamentId() === t.id ? 'Active Workspace' : 'Set Active' }}
              </button>
              @if (auth.isAdmin()) {
                <div class="flex gap-2">
                  <button (click)="editTournament(t)" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200">Edit</button>
                  @if (auth.isSuperAdmin()) {
                    <button (click)="deleteTournament(t.id)" class="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-xs text-rose-300">Delete</button>
                  }
                </div>
              }
            </div>
          </div>
        }
      </div>

      <!-- Create / Edit Modal -->
      @if (modalOpen()) {
        <div class="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div class="w-full max-w-2xl rounded-2xl arena-card-surface p-6 max-h-[90vh] overflow-y-auto">
            <h2 class="font-display text-2xl font-bold uppercase text-white mb-4">
              {{ editingId() ? 'Edit Tournament' : 'Create Tournament' }}
            </h2>
            <form (ngSubmit)="save()" class="space-y-4 text-sm">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Tournament Name</label>
                  <input [(ngModel)]="form.name" name="name" required class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Venue</label>
                  <input [(ngModel)]="form.venue" name="venue" required class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Start Date</label>
                  <input [(ngModel)]="form.start_date" name="start_date" type="date" required class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">End Date</label>
                  <input [(ngModel)]="form.end_date" name="end_date" type="date" required class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Format</label>
                  <select [(ngModel)]="form.format" name="format" class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white">
                    <option value="LEAGUE">League</option>
                    <option value="KNOCKOUT">Knockout</option>
                    <option value="GROUP_KNOCKOUT">Group Stage + Knockout</option>
                    <option value="LEAGUE_KNOCKOUT">League + Knockout</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Status</label>
                  <select [(ngModel)]="form.status" name="status" class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white">
                    <option value="UPCOMING">Upcoming</option>
                    <option value="REGISTRATION">Registration</option>
                    <option value="AUCTION">Auction</option>
                    <option value="LIVE">Live</option>
                    <option value="COMPLETED">Completed</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Number of Teams</label>
                  <input [(ngModel)]="form.number_of_teams" name="number_of_teams" type="number" min="2" max="64" required class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Squad Size Limit</label>
                  <input [(ngModel)]="form.squad_size" name="squad_size" type="number" min="4" max="40" required class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
              </div>
              <div>
                <label class="block text-xs text-slate-400 mb-1">Auction Budget per Team ($ / Points)</label>
                <input [(ngModel)]="form.auction_budget" name="auction_budget" type="number" min="1000" required class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              </div>

              <!-- Configurable Category A (1/3) vs Categories B/C/D (2/3) Budget Allocation -->
              <div class="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 space-y-2.5">
                <div class="flex items-center justify-between">
                  <label class="text-xs font-bold uppercase tracking-wider text-emerald-300">
                    Category Budget Split Rule
                  </label>
                  <label class="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input type="checkbox" [(ngModel)]="form.enable_category_budget_cap" name="enable_category_budget_cap" class="accent-emerald-500" />
                    Enforce Split
                  </label>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <label class="block text-[11px] text-slate-400 mb-1">Category A Share % (Default 1/3 = 33.33%)</label>
                    <input
                      [(ngModel)]="form.category_a_share_percent"
                      name="category_a_share_percent"
                      type="number"
                      step="0.01"
                      min="1"
                      max="99"
                      class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
                    />
                  </div>
                  <div class="text-xs text-slate-300">
                    <div>Cat B, C, D Combined Pool: <b class="text-amber-300">{{ (100 - (form.category_a_share_percent || 33.33)).toFixed(2) }}%</b></div>
                    <div class="flex flex-wrap gap-1.5 mt-1.5">
                      <button type="button" (click)="form.category_a_share_percent = 33.3333" class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">1/3 (33.33%)</button>
                      <button type="button" (click)="form.category_a_share_percent = 25" class="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold">1/4 (25%)</button>
                      <button type="button" (click)="form.category_a_share_percent = 50" class="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold">1/2 (50%)</button>
                    </div>
                  </div>
                </div>
              </div>
              <div>
                <label class="block text-xs text-slate-400 mb-1">Description</label>
                <textarea [(ngModel)]="form.description" name="description" rows="2" class="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white"></textarea>
              </div>
              <div class="flex justify-end gap-3 pt-2">
                <button type="button" (click)="modalOpen.set(false)" class="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">Cancel</button>
                <button type="submit" class="px-5 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold">Save Tournament</button>
              </div>
            </form>
          </div>
        </div>
      }
    </div>
  `,
})
export class TournamentsComponent {
  private api = inject(ApiService);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);

  modalOpen = signal(false);
  editingId = signal<string | null>(null);
  msg = signal('');
  errMsg = signal('');

  form: any = {
    name: '',
    venue: 'National Arena Stadium',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10),
    number_of_teams: 8,
    squad_size: 5,
    format: 'LEAGUE_KNOCKOUT',
    auction_budget: 10000000,
    status: 'UPCOMING',
    description: '',
    enable_category_budget_cap: true,
    category_a_share_percent: 33.3333,
  };

  openCreate(): void {
    this.editingId.set(null);
    this.form = {
      name: '',
      venue: 'National Arena Stadium',
      start_date: new Date().toISOString().slice(0, 10),
      end_date: new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10),
      number_of_teams: 8,
      squad_size: 5,
      format: 'LEAGUE_KNOCKOUT',
      auction_budget: 10000000,
      status: 'UPCOMING',
      description: '',
      enable_category_budget_cap: true,
      category_a_share_percent: 33.3333,
    };
    this.modalOpen.set(true);
  }

  editTournament(t: TournamentSummary): void {
    this.editingId.set(t.id);
    this.form = {
      ...t,
      enable_category_budget_cap: t.rules_config?.enable_category_budget_cap ?? true,
      category_a_share_percent: t.rules_config?.category_a_share_percent ?? 33.3333,
    };
    this.modalOpen.set(true);
  }

  save(): void {
    this.msg.set('');
    this.errMsg.set('');
    const id = this.editingId();
    const catA = Number(this.form.category_a_share_percent || 33.3333);
    const payload = {
      ...this.form,
      rules_config: {
        enable_category_budget_cap: !!this.form.enable_category_budget_cap,
        category_a_share_percent: catA,
        category_bcd_share_percent: +(100 - catA).toFixed(4),
      },
    };
    const req = id ? this.api.patch(`/tournaments/${id}`, payload) : this.api.post('/tournaments', payload);
    req.subscribe({
      next: (created: any) => {
        this.modalOpen.set(false);
        this.msg.set(id ? 'Tournament updated.' : 'Tournament created successfully.');
        this.ctx.loadTournaments(created?.id || id || undefined);
      },
      error: (err) => this.errMsg.set(err?.error?.detail || 'Failed to save tournament.'),
    });
  }

  deleteTournament(id: string): void {
    if (!confirm('Delete this tournament and all associated records?')) return;
    this.api.delete(`/tournaments/${id}`).subscribe({
      next: () => {
        this.msg.set('Tournament deleted.');
        this.ctx.loadTournaments();
      },
      error: (err) => this.errMsg.set(err?.error?.detail || 'Failed to delete.'),
    });
  }
}
