import { CommonModule } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-teams',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
            Teams & <span class="text-emerald-400">Individual History</span>
          </h1>
          <p class="text-sm text-slate-400">
            Team entries, squad size limits, budgets, and per-team auction, bid, and match history.
          </p>
        </div>
        @if (auth.isAdmin()) {
          <button (click)="openCreate()" class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase">
            + Enter New Team
          </button>
        }
      </div>

      @if (toast()) {
        <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">{{ toast() }}</div>
      }
      @if (errMsg()) {
        <div class="px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">{{ errMsg() }}</div>
      }

      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        @for (t of teams(); track t.id) {
          <div class="rounded-2xl arena-card-surface p-5 flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                  <div
                    class="w-12 h-12 rounded-2xl flex items-center justify-center font-display font-bold text-lg text-white shadow-lg border border-white/15"
                    [style.background]="t.primary_color"
                  >
                    {{ t.short_name }}
                  </div>
                  <div>
                    <h2 class="font-display text-xl font-bold text-white">{{ t.name }}</h2>
                    <div class="text-xs text-slate-400">Owner: {{ t.owner_name }} • {{ t.group_name || 'League' }}</div>
                  </div>
                </div>
                <span class="px-2.5 py-1 rounded-lg bg-slate-800 text-xs font-bold text-emerald-300">{{ t.formation }}</span>
              </div>
              @if (auth.currentUser()?.id && t.manager_id === auth.currentUser()?.id) {
                <div class="mt-2 inline-block px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold uppercase">
                  MY TEAM (CAPTAIN)
                </div>
              }

              <div class="mt-4 grid grid-cols-3 gap-2 text-xs">
                <div class="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <div class="text-slate-400 text-[10px]">Remaining</div>
                  <div class="font-bold text-amber-300">\${{ (t.remaining_budget / 1000000).toFixed(2) }}M</div>
                </div>
                <div class="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <div class="text-slate-400 text-[10px]">Spent</div>
                  <div class="font-bold text-emerald-400">\${{ (t.total_spent / 1000000).toFixed(2) }}M</div>
                </div>
                <div class="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <div class="text-slate-400 text-[10px]">Team Size</div>
                  <div class="font-bold text-white">{{ t.player_count }} / {{ t.squad_limit }}</div>
                </div>
              </div>

              <div class="mt-3 text-xs text-slate-400">
                Captain: <span class="text-slate-200">{{ t.captain_name || 'TBD' }}</span>
              </div>
            </div>

            <div class="mt-4 pt-3 border-t border-slate-800 flex flex-wrap justify-between items-center gap-2">
              <button
                (click)="openHistory(t.id)"
                class="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-bold text-emerald-300"
              >
                Team History
              </button>
              <div class="flex items-center gap-2">
                @if (auth.isAdmin() || (auth.isManager() && t.manager_id === auth.currentUser()?.id)) {
                  <a [routerLink]="['/squad-management']" [queryParams]="{ team: t.id }" class="text-xs font-semibold text-sky-300 hover:underline">
                    {{ auth.isManager() ? 'My Squad & XI' : 'Squad & XI' }}
                  </a>
                }
                @if (auth.isAdmin()) {
                  <button (click)="openEdit(t)" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200">Edit</button>
                  <button (click)="deleteTeam(t.id)" class="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-xs text-rose-300">Delete</button>
                }
              </div>
            </div>
          </div>
        }
      </div>

      <!-- Individual Team History Modal -->
      @if (teamDetail(); as d) {
        <div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div class="w-full max-w-4xl rounded-3xl arena-card-surface p-6 max-h-[90vh] overflow-y-auto space-y-5">
            <div class="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div class="flex items-center gap-3">
                <div class="w-12 h-12 rounded-2xl flex items-center justify-center font-display font-bold text-lg text-white" [style.background]="d.primary_color">
                  {{ d.short_name }}
                </div>
                <div>
                  <h2 class="font-display text-2xl font-bold uppercase text-white">{{ d.name }} — Individual History</h2>
                  <p class="text-xs text-slate-400">
                    Team Size: {{ d.player_count }}/{{ d.squad_limit }} • Spent: \${{ d.total_spent.toLocaleString() }} • Remaining: \${{ d.remaining_budget.toLocaleString() }}
                  </p>
                </div>
              </div>
              <button (click)="teamDetail.set(null)" class="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300">Close</button>
            </div>

            <!-- Tabs -->
            <div class="flex flex-wrap gap-2">
              <button
                (click)="historyTab.set('auction')"
                class="px-3.5 py-1.5 rounded-xl text-xs font-bold"
                [ngClass]="historyTab() === 'auction' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300'"
              >
                Auction Acquisitions ({{ d.auction_history?.length || 0 }})
              </button>
              <button
                (click)="historyTab.set('bids')"
                class="px-3.5 py-1.5 rounded-xl text-xs font-bold"
                [ngClass]="historyTab() === 'bids' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300'"
              >
                Bid Log ({{ d.bid_history?.length || 0 }})
              </button>
              <button
                (click)="historyTab.set('squad')"
                class="px-3.5 py-1.5 rounded-xl text-xs font-bold"
                [ngClass]="historyTab() === 'squad' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300'"
              >
                Current Squad ({{ d.squad?.length || 0 }})
              </button>
              <button
                (click)="historyTab.set('matches')"
                class="px-3.5 py-1.5 rounded-xl text-xs font-bold"
                [ngClass]="historyTab() === 'matches' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300'"
              >
                Match History ({{ d.matches?.length || 0 }})
              </button>
            </div>

            @if (historyTab() === 'auction') {
              <div class="space-y-2">
                @for (a of d.auction_history; track a.id) {
                  <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <span class="font-bold text-white">{{ a.player_name }}</span>
                      <span class="ml-2 text-slate-400">{{ a.position }} • OVR {{ a.overall_rating }}</span>
                    </div>
                    <div class="text-right">
                      <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">{{ a.final_status }}</span>
                      <span class="ml-2 font-display text-base font-bold text-amber-300">\${{ a.final_price.toLocaleString() }}</span>
                    </div>
                  </div>
                } @empty {
                  <div class="py-8 text-center text-xs text-slate-500">No auction purchases recorded for this team yet.</div>
                }
              </div>
            }

            @if (historyTab() === 'bids') {
              <div class="space-y-2">
                @for (b of d.bid_history; track b.id) {
                  <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <span class="font-bold text-white">{{ b.player_name }}</span>
                      <span class="ml-2 text-slate-400">({{ b.position }})</span>
                    </div>
                    <div class="flex items-center gap-2">
                      @if (b.is_winning_bid) {
                        <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">TOP BID</span>
                      }
                      <span class="font-display text-base font-bold text-amber-300">\${{ b.amount.toLocaleString() }}</span>
                    </div>
                  </div>
                } @empty {
                  <div class="py-8 text-center text-xs text-slate-500">No live bids placed by this team yet.</div>
                }
              </div>
            }

            @if (historyTab() === 'squad') {
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                @for (s of d.squad; track s.id) {
                  <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <div class="font-bold text-white">{{ s.full_name }}</div>
                      <div class="text-slate-400">{{ s.position }} • OVR {{ s.overall_rating }} • Slot: {{ s.assigned_slot || 'Bench' }}</div>
                    </div>
                    <div class="font-display text-base font-bold text-amber-300">\${{ s.purchase_price.toLocaleString() }}</div>
                  </div>
                } @empty {
                  <div class="col-span-2 py-8 text-center text-xs text-slate-500">Squad is empty.</div>
                }
              </div>
            }

            @if (historyTab() === 'matches') {
              <div class="space-y-2">
                @for (m of d.matches; track m.id) {
                  <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs">
                    <span class="text-slate-400">{{ m.match_date }} • {{ m.stage }}</span>
                    <span class="font-bold text-white">{{ m.home_team }} {{ m.home_score }} - {{ m.away_score }} {{ m.away_team }}</span>
                    <span class="px-2 py-0.5 rounded bg-slate-800 text-emerald-300">{{ m.status }}</span>
                  </div>
                } @empty {
                  <div class="py-8 text-center text-xs text-slate-500">No matches played yet.</div>
                }
              </div>
            }
          </div>
        </div>
      }

      <!-- Team Entry / Edit Modal (Admin Only) -->
      @if (modalOpen()) {
        <div class="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div class="w-full max-w-lg rounded-2xl arena-card-surface p-6">
            <h2 class="font-display text-2xl font-bold uppercase text-white mb-4">
              {{ editingId() ? 'Edit Team & Size' : 'Team Entry' }}
            </h2>
            <form (ngSubmit)="saveTeam()" class="space-y-3 text-sm">
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div class="sm:col-span-2">
                  <label class="block text-xs text-slate-400 mb-1">Team Name</label>
                  <input [(ngModel)]="form.name" name="name" placeholder="Team Name" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Short Code</label>
                  <input [(ngModel)]="form.short_name" name="short_name" placeholder="APX" maxlength="6" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
              </div>

              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Team Size (Squad Limit)</label>
                  <input [(ngModel)]="form.squad_limit" name="squad_limit" type="number" min="1" max="40" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Initial Budget ($)</label>
                  <input [(ngModel)]="form.initial_budget" name="initial_budget" type="number" min="10000" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
              </div>

              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Owner Name</label>
                  <input [(ngModel)]="form.owner_name" name="owner" placeholder="Owner Name" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Captain Name</label>
                  <input [(ngModel)]="form.captain_name" name="captain" placeholder="Captain Name" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
              </div>

              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Formation</label>
                  <select [(ngModel)]="form.formation" name="formation" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                    <option value="4-3-3">4-3-3</option>
                    <option value="4-2-3-1">4-2-3-1</option>
                    <option value="4-4-2">4-4-2</option>
                    <option value="3-5-2">3-5-2</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Team Color</label>
                  <input [(ngModel)]="form.primary_color" name="color" type="color" class="w-full h-10 rounded-xl bg-slate-900 border border-slate-700" />
                </div>
              </div>

              <div class="flex justify-end gap-2 pt-2">
                <button type="button" (click)="modalOpen.set(false)" class="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">Cancel</button>
                <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold">Save Team</button>
              </div>
            </form>
          </div>
        </div>
      }
    </div>
  `,
})
export class TeamsComponent {
  private api = inject(ApiService);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);
  private liveSync = inject(LiveSyncService);

  teams = signal<any[]>([]);
  teamDetail = signal<any>(null);
  historyTab = signal<'auction' | 'bids' | 'squad' | 'matches'>('auction');
  modalOpen = signal(false);
  editingId = signal<string | null>(null);
  toast = signal('');
  errMsg = signal('');

  form: any = {
    name: '',
    short_name: '',
    primary_color: '#10b981',
    owner_name: '',
    captain_name: '',
    formation: '4-3-3',
    squad_limit: 15,
    initial_budget: 10000000,
  };

  constructor() {
    effect(() => {
      this.liveSync.teamsTick();
      this.liveSync.auctionsTick();
      const tId = this.ctx.activeTournamentId();
      if (tId) this.load(tId);
    });
  }

  load(tId: string): void {
    this.api.get<any[]>('/teams', { tournament_id: tId }).subscribe((res) => this.teams.set(res));
  }

  openHistory(teamId: string): void {
    this.historyTab.set('auction');
    this.api.get<any>(`/teams/${teamId}`, { tournament_id: this.ctx.activeTournamentId() }).subscribe((res) => {
      this.teamDetail.set(res);
    });
  }

  openCreate(): void {
    this.editingId.set(null);
    const t = this.ctx.activeTournament();
    this.form = {
      name: '',
      short_name: '',
      primary_color: '#10b981',
      owner_name: '',
      captain_name: '',
      formation: '4-3-3',
      squad_limit: t?.squad_size || 15,
      initial_budget: t?.auction_budget || 10000000,
    };
    this.modalOpen.set(true);
  }

  openEdit(t: any): void {
    this.editingId.set(t.id);
    this.form = {
      name: t.name,
      short_name: t.short_name,
      primary_color: t.primary_color,
      owner_name: t.owner_name,
      captain_name: t.captain_name || '',
      formation: t.formation || '4-3-3',
      squad_limit: t.squad_limit || 15,
      initial_budget: t.initial_budget || 10000000,
    };
    this.modalOpen.set(true);
  }

  saveTeam(): void {
    this.toast.set('');
    this.errMsg.set('');
    const id = this.editingId();
    const payload = { ...this.form, tournament_id: this.ctx.activeTournamentId() || null };
    const req = id ? this.api.patch(`/teams/${id}`, payload) : this.api.post('/teams', payload);
    req.subscribe({
      next: () => {
        this.modalOpen.set(false);
        this.toast.set(id ? 'Team updated.' : 'Team entered into tournament!');
        this.load(this.ctx.activeTournamentId());
      },
      error: (err) => this.errMsg.set(err?.error?.detail || 'Failed to save team.'),
    });
  }

  deleteTeam(id: string): void {
    if (!confirm('Remove this team?')) return;
    this.api.delete(`/teams/${id}`).subscribe(() => {
      this.toast.set('Team deleted.');
      this.load(this.ctx.activeTournamentId());
    });
  }
}
