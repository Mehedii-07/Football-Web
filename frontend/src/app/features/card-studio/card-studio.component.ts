import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { API_BASE, ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';
import { PlayerCardComponent } from '../../shared/components/player-card/player-card.component';

const STUDIO_CATEGORIES = [
  { key: 'SPECIAL', title: 'Special • Legendary Cards', defaultVal: '$1.50M' },
  { key: 'CATEGORY_A', title: 'Category A • Gold Elite Cards', defaultVal: '$500K' },
  { key: 'CATEGORY_B', title: 'Category B • Silver Pro Cards', defaultVal: '$250K' },
  { key: 'CATEGORY_C', title: 'Category C • Bronze Cards', defaultVal: '$120K' },
  { key: 'CATEGORY_D', title: 'Category D • Tactical Dark Cards', defaultVal: '$75K' },
];

@Component({
  selector: 'app-card-studio',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, PlayerCardComponent],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
            Player Card <span class="text-amber-400">Studio</span>
          </h1>
          <p class="text-sm text-slate-400">Category-wise celestial cards and imported custom cards with instant PNG & PDF export.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            (click)="groupByCategory.set(!groupByCategory())"
            class="px-3.5 py-2 rounded-xl border text-xs font-bold uppercase tracking-wider"
            [ngClass]="groupByCategory() ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-slate-900 text-slate-200 border-slate-700'"
          >
            {{ groupByCategory() ? 'Category-Wise: ON' : 'Category-Wise: OFF' }}
          </button>
          <select
            [(ngModel)]="categoryFilter"
            class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
          >
            <option value="">All Categories</option>
            <option value="SPECIAL">Legendary (Special)</option>
            <option value="CATEGORY_A">Gold Elite (Cat A)</option>
            <option value="CATEGORY_B">Silver Pro (Cat B)</option>
            <option value="CATEGORY_C">Bronze (Cat C)</option>
            <option value="CATEGORY_D">Special Dark (Cat D)</option>
          </select>
          @if (auth.isAdmin()) {
            <a
              routerLink="/players"
              class="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase tracking-wider"
            >
              + Import / Add Card
            </a>
          }
        </div>
      </div>

      @if (toast()) {
        <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">{{ toast() }}</div>
      }

      @if (filteredPlayers().length === 0) {
        <div class="rounded-2xl arena-card-surface py-14 px-6 text-center space-y-2">
          <div class="font-display text-2xl font-bold uppercase text-white">No Player Cards Created Yet</div>
          <p class="text-sm text-slate-400">
            Cards will appear automatically as soon as the Admin creates a tournament and adds or imports players.
          </p>
        </div>
      } @else if (groupByCategory() && !categoryFilter) {
        <div class="space-y-8">
          @for (sec of groupedSections(); track sec.key) {
            <div class="space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-slate-900/90 border border-slate-800">
                <div class="flex items-center gap-2.5">
                  <span class="font-display text-xl font-bold uppercase text-amber-300">{{ sec.title }}</span>
                  <span class="px-2.5 py-0.5 rounded-full bg-slate-800 text-xs font-bold text-emerald-300">{{ sec.items.length }} Cards</span>
                </div>
                <span class="text-xs text-slate-400">Category Preset Base: <b class="text-white">{{ sec.defaultVal }}</b></span>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                @for (p of sec.items; track p.id) {
                  <div class="rounded-2xl arena-card-surface p-4 flex flex-col items-center gap-4">
                    <app-player-card [player]="p" [compact]="true"></app-player-card>
                    <div class="w-full flex flex-wrap items-center justify-center gap-2 pt-1">
                      <a [href]="apiBase + '/cards/' + p.id + '/download?fmt=png'" target="_blank" class="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs">PNG</a>
                      <a [href]="apiBase + '/cards/' + p.id + '/download?fmt=pdf'" target="_blank" class="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs">PDF</a>
                      <button (click)="copyShare(p)" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200">Share</button>
                      @if (auth.isAdmin()) {
                        <label class="cursor-pointer px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-xs text-amber-300 font-semibold">
                          Import
                          <input type="file" accept="image/*" class="hidden" (change)="uploadCustomCard(p.id, $event)" />
                        </label>
                        <button (click)="regenerate(p.id)" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-emerald-300">Regen</button>
                      }
                    </div>
                  </div>
                }
              </div>
            </div>
          }
        </div>
      } @else {
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          @for (p of filteredPlayers(); track p.id) {
            <div class="rounded-2xl arena-card-surface p-4 flex flex-col items-center gap-4">
              <app-player-card [player]="p" [compact]="true"></app-player-card>
              <div class="w-full flex flex-wrap items-center justify-center gap-2 pt-1">
                <a [href]="apiBase + '/cards/' + p.id + '/download?fmt=png'" target="_blank" class="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs">PNG</a>
                <a [href]="apiBase + '/cards/' + p.id + '/download?fmt=pdf'" target="_blank" class="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs">PDF</a>
                <button (click)="copyShare(p)" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200">Share</button>
                @if (auth.isAdmin()) {
                  <label class="cursor-pointer px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-xs text-amber-300 font-semibold">
                    Import
                    <input type="file" accept="image/*" class="hidden" (change)="uploadCustomCard(p.id, $event)" />
                  </label>
                  <button (click)="regenerate(p.id)" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-emerald-300">Regen</button>
                }
              </div>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class CardStudioComponent {
  private api = inject(ApiService);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);
  private liveSync = inject(LiveSyncService);

  apiBase = API_BASE;
  players = signal<any[]>([]);
  categoryFilter = '';
  groupByCategory = signal(true);
  toast = signal('');

  groupedSections = computed(() => {
    const all = this.players();
    return STUDIO_CATEGORIES.map((c) => ({
      ...c,
      items: all.filter((p) => p.category === c.key),
    })).filter((s) => s.items.length > 0);
  });

  constructor() {
    effect(() => {
      this.liveSync.playersTick();
      this.liveSync.auctionsTick();
      const tId = this.ctx.activeTournamentId();
      if (tId) {
        this.api.get<any[]>('/players', { tournament_id: tId }).subscribe((res) => this.players.set(res));
      }
    });
  }

  filteredPlayers() {
    if (!this.categoryFilter) return this.players();
    return this.players().filter((p) => p.category === this.categoryFilter);
  }

  uploadCustomCard(playerId: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files?.length) return;
    const fd = new FormData();
    fd.append('file', input.files[0]);
    this.api.upload<any>(`/players/${playerId}/custom-card?apply_extracted=true`, fd).subscribe({
      next: (res) => {
        this.toast.set(`Imported custom card for ${res.player.full_name} (${res.extracted.category_label})!`);
        const tId = this.ctx.activeTournamentId();
        if (tId) this.api.get<any[]>('/players', { tournament_id: tId }).subscribe((list) => this.players.set(list));
      },
    });
    input.value = '';
  }

  regenerate(playerId: string): void {
    this.api.post(`/cards/${playerId}/generate`, {}).subscribe(() => {
      this.toast.set('Card regenerated and version incremented!');
    });
  }

  copyShare(p: any): void {
    const token = p.latest_card?.share_token;
    const url = token ? `${window.location.origin}/api/v1/cards/share/${token}` : window.location.href;
    navigator.clipboard?.writeText(url);
    this.toast.set(`Share link copied for ${p.full_name}!`);
  }
}
