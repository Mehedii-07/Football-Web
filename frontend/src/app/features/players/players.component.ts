import { CommonModule } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { API_BASE, ApiService, mediaUrl } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';
import { PlayerCardComponent } from '../../shared/components/player-card/player-card.component';

@Component({
  selector: 'app-players',
  standalone: true,
  imports: [CommonModule, FormsModule, PlayerCardComponent],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
            Player <span class="text-emerald-400">Registry</span>
          </h1>
          <p class="text-sm text-slate-400">Register, search, bulk-import, and auto-generate official player cards.</p>
        </div>

        @if (auth.isAdmin()) {
          <div class="flex flex-wrap items-center gap-2">
            <label class="cursor-pointer px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white">
              Bulk Import (CSV / XLSX)
              <input type="file" accept=".csv,.xlsx" class="hidden" (change)="onBulkImport($event)" />
            </label>
            <button
              (click)="openCreate()"
              class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase tracking-wider"
            >
              + Add Player
            </button>
          </div>
        }
      </div>

      @if (toast()) {
        <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">{{ toast() }}</div>
      }

      <!-- Filters Bar -->
      <div class="rounded-2xl arena-card-surface p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <input
          [(ngModel)]="search"
          (ngModelChange)="loadPlayers()"
          placeholder="Search name, code, nation..."
          class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
        />
        <select [(ngModel)]="position" (ngModelChange)="loadPlayers()" class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white">
          <option value="">All Positions</option>
          @for (pos of positions; track pos) {
            <option [value]="pos">{{ pos }}</option>
          }
        </select>
        <select [(ngModel)]="category" (ngModelChange)="loadPlayers()" class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white">
          <option value="">All Categories</option>
          <option value="SPECIAL">Special (Legendary)</option>
          <option value="CATEGORY_A">Category A (Gold)</option>
          <option value="CATEGORY_B">Category B (Silver)</option>
          <option value="CATEGORY_C">Category C (Bronze)</option>
          <option value="CATEGORY_D">Category D (Dark)</option>
        </select>
        <select [(ngModel)]="sortBy" (ngModelChange)="loadPlayers()" class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white">
          <option value="overall_rating">Sort: Overall Rating</option>
          <option value="base_price">Sort: Base Price</option>
          <option value="full_name">Sort: Name</option>
        </select>
        <select [(ngModel)]="sortDir" (ngModelChange)="loadPlayers()" class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white">
          <option value="desc">Descending</option>
          <option value="asc">Ascending</option>
        </select>
      </div>

      <!-- Players Table -->
      <div class="rounded-2xl arena-card-surface overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-900/90 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <tr>
                <th class="px-4 py-3">Player</th>
                <th class="px-4 py-3">Pos</th>
                <th class="px-4 py-3">OVR</th>
                <th class="px-4 py-3">Category</th>
                <th class="px-4 py-3">Base Price</th>
                <th class="px-4 py-3">Status</th>
                <th class="px-4 py-3">Team</th>
                <th class="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/70">
              @for (p of players(); track p.id) {
                <tr class="hover:bg-slate-900/40 transition-colors">
                  <td class="px-4 py-3">
                    <div class="flex items-center gap-3">
                      <div class="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 overflow-hidden flex items-center justify-center text-xs font-bold text-emerald-400 shrink-0">
                        @if (p.photo_url) {
                          <img [src]="media(p.photo_url)" class="w-full h-full object-cover" />
                        } @else {
                          #{{ p.jersey_number }}
                        }
                      </div>
                      <div>
                        <div class="font-semibold text-white">{{ p.full_name }}</div>
                        <div class="text-xs text-slate-400 font-mono">{{ p.player_code }} • {{ p.nationality }}</div>
                      </div>
                    </div>
                  </td>
                  <td class="px-4 py-3"><span class="px-2 py-0.5 rounded bg-slate-800 font-bold text-xs text-emerald-300">{{ p.position }}</span></td>
                  <td class="px-4 py-3 font-display text-xl font-bold text-amber-300">{{ p.overall_rating }}</td>
                  <td class="px-4 py-3 text-xs text-slate-300">{{ p.category.replace('_', ' ') }}</td>
                  <td class="px-4 py-3 font-semibold text-white">\${{ p.base_price.toLocaleString() }}</td>
                  <td class="px-4 py-3">
                    <span
                      class="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase"
                      [ngClass]="p.availability_status === 'SOLD' ? 'bg-emerald-500/20 text-emerald-300' : p.availability_status === 'UNSOLD' ? 'bg-rose-500/20 text-rose-300' : 'bg-sky-500/20 text-sky-300'"
                    >
                      {{ p.availability_status }}
                    </span>
                  </td>
                  <td class="px-4 py-3 text-xs text-slate-300">{{ p.current_team_name || 'Auction Pool' }}</td>
                  <td class="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    <button (click)="selectedPlayer.set(p)" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-emerald-300">Profile & Card</button>
                    @if (auth.isAdmin()) {
                      <label class="cursor-pointer px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-sky-300">
                        Photo
                        <input type="file" accept="image/*" class="hidden" (change)="uploadPhoto(p.id, $event)" />
                      </label>
                      <button (click)="editPlayer(p)" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200">Edit</button>
                      <button (click)="deletePlayer(p.id)" class="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-xs text-rose-300">Delete</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="8" class="py-10 text-center text-slate-500 text-sm">No players match your filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>

      <!-- Profile & Card Drawer Modal -->
      @if (selectedPlayer()) {
        <div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div class="w-full max-w-3xl rounded-3xl arena-card-surface p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center max-h-[92vh] overflow-y-auto">
            <div class="md:col-span-5">
              <app-player-card [player]="selectedPlayer()" [compact]="true"></app-player-card>
            </div>
            <div class="md:col-span-7 space-y-3 text-sm">
              <div class="flex items-start justify-between">
                <div>
                  <div class="text-xs font-mono text-emerald-400">{{ selectedPlayer().player_code }}</div>
                  <h2 class="font-display text-2xl font-bold text-white">{{ selectedPlayer().full_name }}</h2>
                  <p class="text-xs text-slate-400">{{ selectedPlayer().nationality }} • {{ selectedPlayer().playing_foot }} Foot • #{{ selectedPlayer().jersey_number }}</p>
                </div>
                <button (click)="selectedPlayer.set(null)" class="px-3 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs">Close</button>
              </div>
              <p class="text-xs text-slate-300 bg-slate-900/70 p-3 rounded-xl border border-slate-800">
                {{ selectedPlayer().description || 'Official registered tournament player.' }}
              </p>
              <div class="grid grid-cols-3 gap-2 text-xs">
                <div class="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <div class="text-slate-400 text-[10px]">Goals</div>
                  <div class="font-bold text-emerald-400 text-base">{{ selectedPlayer().stats?.goals || 0 }}</div>
                </div>
                <div class="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <div class="text-slate-400 text-[10px]">Assists</div>
                  <div class="font-bold text-sky-400 text-base">{{ selectedPlayer().stats?.assists || 0 }}</div>
                </div>
                <div class="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                  <div class="text-slate-400 text-[10px]">MOTM</div>
                  <div class="font-bold text-amber-400 text-base">{{ selectedPlayer().stats?.motm_awards || 0 }}</div>
                </div>
              </div>
              <div class="flex flex-wrap gap-2 pt-2">
                <a [href]="apiBase + '/cards/' + selectedPlayer().id + '/download?fmt=png'" target="_blank" class="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs">Download PNG</a>
                <a [href]="apiBase + '/cards/' + selectedPlayer().id + '/download?fmt=pdf'" target="_blank" class="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs">Download PDF</a>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- Add / Edit Modal -->
      @if (formOpen()) {
        <div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div class="w-full max-w-2xl rounded-2xl arena-card-surface p-6 max-h-[90vh] overflow-y-auto">
            <h2 class="font-display text-2xl font-bold uppercase text-white mb-4">{{ editingId() ? 'Edit Player' : 'Register Player' }}</h2>
            <form (ngSubmit)="savePlayer()" class="space-y-4 text-sm">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Full Name</label>
                  <input [(ngModel)]="form.full_name" name="full_name" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Nationality</label>
                  <input [(ngModel)]="form.nationality" name="nationality" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Position</label>
                  <select [(ngModel)]="form.position" name="position" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                    @for (pos of positions; track pos) { <option [value]="pos">{{ pos }}</option> }
                  </select>
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Category (Auto-Selects Card)</label>
                  <select [(ngModel)]="form.category" name="category" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                    <option value="CATEGORY_A">Category A (Premium Gold)</option>
                    <option value="CATEGORY_B">Category B (Silver)</option>
                    <option value="CATEGORY_C">Category C (Bronze)</option>
                    <option value="CATEGORY_D">Category D (Special Dark)</option>
                    <option value="SPECIAL">Special (Legendary)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Overall Rating (40-99)</label>
                  <input [(ngModel)]="form.overall_rating" name="overall_rating" type="number" min="40" max="99" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Base Auction Price ($)</label>
                  <input [(ngModel)]="form.base_price" name="base_price" type="number" min="1000" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Jersey #</label>
                  <input [(ngModel)]="form.jersey_number" name="jersey_number" type="number" min="1" max="99" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Playing Foot</label>
                  <select [(ngModel)]="form.playing_foot" name="playing_foot" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                    <option value="Right">Right</option>
                    <option value="Left">Left</option>
                    <option value="Both">Both</option>
                  </select>
                </div>
              </div>
              <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
                <div><label class="block text-[10px] text-slate-400">PAC</label><input [(ngModel)]="form.pace" name="pace" type="number" class="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white" /></div>
                <div><label class="block text-[10px] text-slate-400">SHO</label><input [(ngModel)]="form.shooting" name="shooting" type="number" class="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white" /></div>
                <div><label class="block text-[10px] text-slate-400">PAS</label><input [(ngModel)]="form.passing" name="passing" type="number" class="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white" /></div>
                <div><label class="block text-[10px] text-slate-400">DRI</label><input [(ngModel)]="form.dribbling" name="dribbling" type="number" class="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white" /></div>
                <div><label class="block text-[10px] text-slate-400">DEF</label><input [(ngModel)]="form.defending" name="defending" type="number" class="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white" /></div>
                <div><label class="block text-[10px] text-slate-400">PHY</label><input [(ngModel)]="form.physical" name="physical" type="number" class="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white" /></div>
              </div>
              <div class="flex justify-end gap-3 pt-2">
                <button type="button" (click)="formOpen.set(false)" class="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">Cancel</button>
                <button type="submit" class="px-5 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold">Save & Generate Card</button>
              </div>
            </form>
          </div>
        </div>
      }
    </div>
  `,
})
export class PlayersComponent {
  private api = inject(ApiService);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);
  private liveSync = inject(LiveSyncService);

  apiBase = API_BASE;
  media = mediaUrl;
  positions = ['GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LW', 'RW', 'ST'];
  players = signal<any[]>([]);
  selectedPlayer = signal<any>(null);
  formOpen = signal(false);
  editingId = signal<string | null>(null);
  toast = signal('');

  search = '';
  position = '';
  category = '';
  sortBy = 'overall_rating';
  sortDir = 'desc';

  form: any = {
    full_name: '',
    nationality: 'International',
    position: 'ST',
    category: 'CATEGORY_A',
    overall_rating: 85,
    base_price: 500000,
    jersey_number: 9,
    playing_foot: 'Right',
    pace: 85,
    shooting: 84,
    passing: 78,
    dribbling: 85,
    defending: 48,
    physical: 77,
  };

  constructor() {
    effect(() => {
      this.liveSync.playersTick();
      this.liveSync.auctionsTick();
      const tId = this.ctx.activeTournamentId();
      if (tId) this.loadPlayers();
    });
  }

  loadPlayers(): void {
    this.api.get<any[]>('/players', {
      tournament_id: this.ctx.activeTournamentId() || undefined,
      search: this.search,
      position: this.position,
      category: this.category,
      sort_by: this.sortBy,
      sort_dir: this.sortDir,
    }).subscribe((res) => this.players.set(res));
  }

  openCreate(): void {
    this.editingId.set(null);
    this.form = {
      full_name: '', nationality: 'International', position: 'ST', category: 'CATEGORY_A',
      overall_rating: 85, base_price: 500000, jersey_number: 9, playing_foot: 'Right',
      pace: 85, shooting: 84, passing: 78, dribbling: 85, defending: 48, physical: 77,
    };
    this.formOpen.set(true);
  }

  editPlayer(p: any): void {
    this.editingId.set(p.id);
    this.form = { ...p };
    this.formOpen.set(true);
  }

  savePlayer(): void {
    const id = this.editingId();
    const payload = { ...this.form, tournament_id: this.ctx.activeTournamentId() };
    const req = id ? this.api.patch(`/players/${id}`, payload) : this.api.post('/players', payload);
    req.subscribe({
      next: () => {
        this.formOpen.set(false);
        this.toast.set(id ? 'Player updated & card regenerated.' : 'Player registered & card generated!');
        this.loadPlayers();
      },
    });
  }

  deletePlayer(id: string): void {
    if (!confirm('Remove player from tournament?')) return;
    this.api.delete(`/players/${id}`).subscribe(() => {
      this.toast.set('Player deleted.');
      this.loadPlayers();
    });
  }

  uploadPhoto(playerId: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files?.length) return;
    const fd = new FormData();
    fd.append('file', input.files[0]);
    this.api.upload(`/players/${playerId}/photo`, fd).subscribe(() => {
      this.toast.set('Photo uploaded & card regenerated!');
      this.loadPlayers();
    });
  }

  onBulkImport(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files?.length) return;
    const fd = new FormData();
    fd.append('file', input.files[0]);
    this.api.upload<any>(`/players/import?tournament_id=${this.ctx.activeTournamentId()}`, fd).subscribe((res) => {
      this.toast.set(`Imported ${res.imported} players (${res.errors?.length || 0} skipped).`);
      this.loadPlayers();
    });
  }
}
