import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { API_BASE, ApiService, mediaUrl } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';
import { PlayerCardComponent, PlayerCardData } from '../../shared/components/player-card/player-card.component';

const CATEGORY_INFO: Record<string, { label: string; short: string; defaultPrice: number; defaultOvr: number }> = {
  SPECIAL: { label: 'Special • Legendary', short: 'Special', defaultPrice: 1500000, defaultOvr: 92 },
  CATEGORY_A: { label: 'Category A • Gold Elite', short: 'Cat A', defaultPrice: 500000, defaultOvr: 88 },
  CATEGORY_B: { label: 'Category B • Silver Pro', short: 'Cat B', defaultPrice: 250000, defaultOvr: 82 },
  CATEGORY_C: { label: 'Category C • Bronze', short: 'Cat C', defaultPrice: 120000, defaultOvr: 76 },
  CATEGORY_D: { label: 'Category D • Tactical Dark', short: 'Cat D', defaultPrice: 75000, defaultOvr: 72 },
};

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
          <p class="text-sm text-slate-400">Register players, import custom cards with automatic data & category-value extraction, and generate cards.</p>
        </div>

        @if (auth.isAdmin()) {
          <div class="flex flex-wrap items-center gap-2">
            <label class="cursor-pointer px-4 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-bold text-amber-300 uppercase tracking-wider">
              Import Custom Card
              <input type="file" accept="image/*" class="hidden" (change)="importCardQuick($event)" />
            </label>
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

      <!-- Category-Wise Summary Filter Pills -->
      <div class="flex flex-wrap items-center gap-2">
        <button
          (click)="setCategoryFilter('')"
          class="px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors"
          [ngClass]="category === '' ? 'bg-emerald-500 text-slate-950 border-emerald-400' : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:border-slate-500'"
        >
          All Categories ({{ allPlayersCount() }})
        </button>
        @for (c of categoryKeys; track c) {
          <button
            (click)="setCategoryFilter(c)"
            class="px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors"
            [ngClass]="category === c ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:border-amber-400/50'"
          >
            {{ categoryLabel(c).short }} ({{ categoryCount(c) }})
          </button>
        }
      </div>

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
          <option value="base_price">Sort: Card Value / Price</option>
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
                <th class="px-4 py-3">Player / Card</th>
                <th class="px-4 py-3">Pos</th>
                <th class="px-4 py-3">OVR</th>
                <th class="px-4 py-3">Category</th>
                <th class="px-4 py-3">Card Value</th>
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
                      <div class="w-10 h-12 rounded-xl bg-slate-800 border border-slate-700 overflow-hidden flex items-center justify-center text-xs font-bold text-emerald-400 shrink-0">
                        @if (p.custom_card_url || p.photo_url) {
                          <img [src]="media(p.custom_card_url || p.photo_url)" class="w-full h-full object-cover" />
                        } @else {
                          #{{ p.jersey_number }}
                        }
                      </div>
                      <div>
                        <div class="flex items-center gap-1.5">
                          <span class="font-semibold text-white">{{ p.full_name }}</span>
                          @if (p.custom_card_url) {
                            <span class="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[9px] font-bold uppercase text-amber-300">Custom Card</span>
                          }
                        </div>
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
                      <label class="cursor-pointer px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-xs text-amber-300">
                        Import Card
                        <input type="file" accept="image/*" class="hidden" (change)="uploadCustomCardForPlayer(p.id, $event)" />
                      </label>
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
                  <div class="text-xs font-mono text-emerald-400">{{ selectedPlayer().player_code }} • {{ selectedPlayer().category.replace('_', ' ') }}</div>
                  <h2 class="font-display text-2xl font-bold text-white">{{ selectedPlayer().full_name }}</h2>
                  <p class="text-xs text-slate-400">{{ selectedPlayer().nationality }} • {{ selectedPlayer().playing_foot }} Foot • #{{ selectedPlayer().jersey_number }}</p>
                </div>
                <button (click)="selectedPlayer.set(null)" class="px-3 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs">Close</button>
              </div>
              <div class="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 flex items-center justify-between text-xs">
                <span class="text-amber-200 font-semibold">Card Value (Base Price)</span>
                <span class="font-display text-xl font-bold text-amber-300">\${{ selectedPlayer().base_price.toLocaleString() }}</span>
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

      <!-- Single Player Entry / Card Import Modal -->
      @if (formOpen()) {
        <div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div class="w-full max-w-4xl rounded-2xl arena-card-surface p-6 max-h-[92vh] overflow-y-auto">
            <div class="flex items-center justify-between mb-4">
              <div>
                <h2 class="font-display text-2xl font-bold uppercase text-white">
                  {{ editingId() ? 'Edit Player & Card' : 'Single Player Card Entry' }}
                </h2>
                <p class="text-xs text-slate-400">Import your own created card to extract its player info, category & card value — or configure manually.</p>
              </div>
              <button type="button" (click)="formOpen.set(false)" class="px-3 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs">Close</button>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <!-- Live Preview Column (Custom Imported Card OR Celestial Auto Card) -->
              <div class="lg:col-span-4 space-y-3">
                <div class="rounded-2xl bg-slate-900/80 border border-slate-800 p-3 space-y-2.5">
                  <div class="flex items-center justify-between">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-amber-300">Import Custom Card</span>
                    @if (form.custom_card_url) {
                      <button type="button" (click)="clearCustomCard()" class="text-[10px] text-rose-400 hover:underline">Use Auto Design</button>
                    }
                  </div>
                  <label class="cursor-pointer block w-full py-2.5 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-dashed border-amber-400/60 text-center text-xs font-bold text-amber-200 transition-colors">
                    {{ extracting() ? 'Extracting Card Data...' : (form.custom_card_url ? 'Replace Custom Card Image' : 'Upload Your Player Card (PNG / JPG)') }}
                    <input type="file" accept="image/*" class="hidden" (change)="onExtractCustomCard($event)" />
                  </label>
                  @if (extractedSummary()) {
                    <div class="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-[11px] text-emerald-200 space-y-1">
                      <div class="font-bold text-emerald-300">Extracted Card Data</div>
                      <div>Category: <b>{{ categoryLabel(form.category).label }}</b></div>
                      <div>Card Value: <b>\${{ (+form.base_price || 0).toLocaleString() }}</b></div>
                      <div class="text-[10px] text-slate-300">Detected via: {{ extractedSummary()?.sources }}</div>
                    </div>
                  }
                </div>

                <app-player-card [player]="previewCardData()" [compact]="true"></app-player-card>

                <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800 text-center">
                  <div class="text-[10px] uppercase tracking-wider text-slate-400">Active Category & Card Value</div>
                  <div class="font-bold text-xs text-amber-300 mt-0.5">{{ categoryLabel(form.category).label }}</div>
                  <div class="font-display text-2xl font-bold text-emerald-400">\${{ (+form.base_price || 0).toLocaleString() }}</div>
                </div>
              </div>

              <!-- Form Fields Column -->
              <form (ngSubmit)="savePlayer()" class="lg:col-span-8 space-y-4 text-sm">
                @if (errMsg()) {
                  <div class="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">{{ errMsg() }}</div>
                }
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
                    <label class="block text-xs text-slate-400 mb-1">Category (Category-Wise Card Tier)</label>
                    <select [(ngModel)]="form.category" (ngModelChange)="onCategoryChange($event)" name="category" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                      <option value="SPECIAL">Special (Legendary)</option>
                      <option value="CATEGORY_A">Category A (Gold Elite)</option>
                      <option value="CATEGORY_B">Category B (Silver Pro)</option>
                      <option value="CATEGORY_C">Category C (Bronze)</option>
                      <option value="CATEGORY_D">Category D (Tactical Dark)</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs text-slate-400 mb-1">Overall Rating (40-99)</label>
                    <input [(ngModel)]="form.overall_rating" name="overall_rating" type="number" min="40" max="99" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                  </div>
                  <div>
                    <label class="block text-xs text-slate-400 mb-1">Card Value / Base Auction Price ($)</label>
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

                <!-- Category-Wise Quick Value Selector -->
                <div class="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
                  <div class="flex items-center justify-between text-[11px] text-slate-400">
                    <span class="font-bold uppercase tracking-wider">Category-Wise Quick Value & Tier</span>
                    <label class="inline-flex items-center gap-1.5 cursor-pointer text-slate-300">
                      <input type="checkbox" [(ngModel)]="autoSyncCategoryValue" name="autoSyncCategoryValue" class="rounded" />
                      Auto-update value when category changes
                    </label>
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    @for (c of categoryKeys; track c) {
                      <button
                        type="button"
                        (click)="applyCategoryPreset(c)"
                        class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors"
                        [ngClass]="form.category === c ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-amber-400/50'"
                      >
                        {{ categoryLabel(c).short }} • \${{ (categoryLabel(c).defaultPrice / 1000) }}K
                      </button>
                    }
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
                  <button type="submit" [disabled]="saving()" class="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold disabled:opacity-50">
                    {{ saving() ? 'Saving...' : (form.custom_card_url ? 'Save Player & Imported Card' : 'Save & Generate Card') }}
                  </button>
                </div>
              </form>
            </div>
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
  categoryKeys = ['SPECIAL', 'CATEGORY_A', 'CATEGORY_B', 'CATEGORY_C', 'CATEGORY_D'];

  allPlayers = signal<any[]>([]);
  players = signal<any[]>([]);
  selectedPlayer = signal<any>(null);
  formOpen = signal(false);
  editingId = signal<string | null>(null);
  extracting = signal(false);
  saving = signal(false);
  errMsg = signal('');
  extractedSummary = signal<{ sources: string } | null>(null);
  toast = signal('');
  autoSyncCategoryValue = true;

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
    overall_rating: 88,
    base_price: 500000,
    jersey_number: 9,
    playing_foot: 'Right',
    custom_card_url: null,
    pace: 85,
    shooting: 84,
    passing: 78,
    dribbling: 85,
    defending: 48,
    physical: 77,
  };

  allPlayersCount = computed(() => this.allPlayers().length);

  constructor() {
    effect(() => {
      this.liveSync.playersTick();
      this.liveSync.auctionsTick();
      const tId = this.ctx.activeTournamentId();
      if (tId) this.loadPlayers();
    });
  }

  categoryLabel(cat: string) {
    return CATEGORY_INFO[cat] || CATEGORY_INFO['CATEGORY_A'];
  }

  categoryCount(cat: string): number {
    return this.allPlayers().filter((p) => p.category === cat).length;
  }

  setCategoryFilter(cat: string): void {
    this.category = cat;
    this.loadPlayers();
  }

  previewCardData(): PlayerCardData {
    return {
      full_name: this.form.full_name || 'NEW PLAYER',
      position: this.form.position || 'ST',
      category: this.form.category || 'CATEGORY_A',
      overall_rating: +this.form.overall_rating || 85,
      base_price: +this.form.base_price || 500000,
      jersey_number: +this.form.jersey_number || 10,
      nationality: this.form.nationality || 'International',
      photo_url: this.form.photo_url || null,
      custom_card_url: this.form.custom_card_url || null,
      pace: +this.form.pace || 75,
      shooting: +this.form.shooting || 75,
      passing: +this.form.passing || 75,
      dribbling: +this.form.dribbling || 75,
      defending: +this.form.defending || 65,
      physical: +this.form.physical || 75,
    };
  }

  loadPlayers(): void {
    const tId = this.ctx.activeTournamentId() || undefined;
    this.api.get<any[]>('/players', {
      tournament_id: tId,
      search: this.search,
      position: this.position,
      category: this.category,
      sort_by: this.sortBy,
      sort_dir: this.sortDir,
    }).subscribe((res) => this.players.set(res));

    if (tId && !this.category && !this.search && !this.position) {
      this.api.get<any[]>('/players', { tournament_id: tId }).subscribe((all) => this.allPlayers.set(all));
    } else if (tId && this.allPlayers().length === 0) {
      this.api.get<any[]>('/players', { tournament_id: tId }).subscribe((all) => this.allPlayers.set(all));
    }
  }

  openCreate(): void {
    this.editingId.set(null);
    this.extractedSummary.set(null);
    this.errMsg.set('');
    this.form = {
      full_name: '', nationality: 'International', position: 'ST', category: 'CATEGORY_A',
      overall_rating: 88, base_price: 500000, jersey_number: 9, playing_foot: 'Right',
      custom_card_url: null, photo_url: null,
      pace: 85, shooting: 84, passing: 78, dribbling: 85, defending: 48, physical: 77,
    };
    this.formOpen.set(true);
  }

  editPlayer(p: any): void {
    this.editingId.set(p.id);
    this.extractedSummary.set(null);
    this.errMsg.set('');
    this.form = { ...p };
    this.formOpen.set(true);
  }

  onCategoryChange(cat: string): void {
    if (this.autoSyncCategoryValue && CATEGORY_INFO[cat]) {
      this.form.base_price = CATEGORY_INFO[cat].defaultPrice;
    }
  }

  applyCategoryPreset(cat: string): void {
    const info = CATEGORY_INFO[cat];
    if (!info) return;
    this.form.category = cat;
    this.form.base_price = info.defaultPrice;
    if (!this.editingId()) {
      this.form.overall_rating = info.defaultOvr;
    }
  }

  clearCustomCard(): void {
    this.form.custom_card_url = null;
    this.extractedSummary.set(null);
  }

  onExtractCustomCard(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files?.length) return;
    const file = input.files[0];
    this.runExtractFile(file);
    input.value = '';
  }

  importCardQuick(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files?.length) return;
    const file = input.files[0];
    this.openCreate();
    this.runExtractFile(file);
    input.value = '';
  }

  private runExtractFile(file: File): void {
    const fd = new FormData();
    fd.append('file', file);
    this.extracting.set(true);
    this.api.upload<any>('/cards/extract', fd).subscribe({
      next: (res) => {
        this.extracting.set(false);
        this.form = {
          ...this.form,
          custom_card_url: res.custom_card_url,
          full_name: res.full_name || this.form.full_name,
          nationality: res.nationality || this.form.nationality,
          position: res.position || this.form.position,
          category: res.category || this.form.category,
          overall_rating: res.overall_rating ?? this.form.overall_rating,
          base_price: res.base_price ?? this.form.base_price,
          jersey_number: res.jersey_number ?? this.form.jersey_number,
          playing_foot: res.playing_foot || this.form.playing_foot,
          description: res.description || this.form.description,
          pace: res.pace ?? this.form.pace,
          shooting: res.shooting ?? this.form.shooting,
          passing: res.passing ?? this.form.passing,
          dribbling: res.dribbling ?? this.form.dribbling,
          defending: res.defending ?? this.form.defending,
          physical: res.physical ?? this.form.physical,
        };
        this.extractedSummary.set({
          sources: (res.extraction_sources || ['artwork']).join(', '),
        });
        this.toast.set(`Card imported! Extracted ${res.category_label} • Value $${Number(res.card_value).toLocaleString()}.`);
      },
      error: (err) => {
        this.extracting.set(false);
        this.toast.set(err?.error?.detail || 'Could not extract card data.');
      },
    });
  }

  uploadCustomCardForPlayer(playerId: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files?.length) return;
    const fd = new FormData();
    fd.append('file', input.files[0]);
    this.api.upload<any>(`/players/${playerId}/custom-card?apply_extracted=true`, fd).subscribe({
      next: (res) => {
        this.toast.set(`Imported custom card for ${res.player.full_name} (${res.extracted.category_label} • $${Number(res.extracted.card_value).toLocaleString()}) — ready in Auction!`);
        this.loadPlayers();
      },
    });
    input.value = '';
  }

  savePlayer(): void {
    this.errMsg.set('');
    const tId = this.ctx.activeTournamentId();
    if (!this.editingId() && !tId) {
      this.errMsg.set('Please create or select a Tournament first before adding players.');
      return;
    }
    const id = this.editingId();
    const payload: any = {
      full_name: String(this.form.full_name || '').trim(),
      nationality: String(this.form.nationality || 'International').trim(),
      position: this.form.position || 'ST',
      category: this.form.category || 'CATEGORY_A',
      overall_rating: Number(this.form.overall_rating || 85),
      base_price: Number(this.form.base_price || 500000),
      jersey_number: Number(this.form.jersey_number || 10),
      playing_foot: this.form.playing_foot || 'Right',
      photo_url: this.form.photo_url || null,
      custom_card_url: this.form.custom_card_url || null,
      description: this.form.description || null,
      pace: Number(this.form.pace || 75),
      shooting: Number(this.form.shooting || 75),
      passing: Number(this.form.passing || 75),
      dribbling: Number(this.form.dribbling || 75),
      defending: Number(this.form.defending || 65),
      physical: Number(this.form.physical || 75),
    };
    if (!id) {
      payload.tournament_id = tId;
    }

    this.saving.set(true);
    const req = id ? this.api.patch(`/players/${id}`, payload) : this.api.post('/players', payload);
    req.subscribe({
      next: () => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.toast.set(id ? 'Player & card updated (visible in Auction)!' : 'Player registered & saved to database!');
        this.api.get<any[]>('/players', { tournament_id: tId || undefined }).subscribe((all) => this.allPlayers.set(all));
        this.loadPlayers();
      },
      error: (err) => {
        this.saving.set(false);
        this.errMsg.set(err?.error?.detail || 'Failed to save player to database.');
      },
    });
  }

  deletePlayer(id: string): void {
    if (!confirm('Remove player from tournament?')) return;
    this.api.delete(`/players/${id}`).subscribe(() => {
      this.toast.set('Player deleted.');
      this.api.get<any[]>('/players', { tournament_id: this.ctx.activeTournamentId() || undefined }).subscribe((all) => this.allPlayers.set(all));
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
    input.value = '';
  }

  onBulkImport(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files?.length) return;
    const fd = new FormData();
    fd.append('file', input.files[0]);
    this.api.upload<any>(`/players/import?tournament_id=${this.ctx.activeTournamentId()}`, fd).subscribe((res) => {
      this.toast.set(`Imported ${res.imported} players (${res.errors?.length || 0} skipped).`);
      this.api.get<any[]>('/players', { tournament_id: this.ctx.activeTournamentId() || undefined }).subscribe((all) => this.allPlayers.set(all));
      this.loadPlayers();
    });
    input.value = '';
  }
}
