import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, Volume2, VolumeX } from 'lucide-angular';
import { ApiService, wsUrl } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';
import { PlayerCardComponent } from '../../shared/components/player-card/player-card.component';

@Component({
  selector: 'app-live-auction',
  standalone: true,
  imports: [CommonModule, FormsModule, PlayerCardComponent, LucideAngularModule],
  template: `
    <div class="space-y-5 relative">
      <!-- Top Bar -->
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div class="flex items-center gap-2.5">
            <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
              Live Auction <span class="text-amber-400">Arena</span>
            </h1>
            @if (auction()?.status === 'LIVE') {
              <span class="px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[11px] font-bold uppercase animate-pulse">
                ● LIVE
              </span>
            } @else if (auction()?.status === 'PAUSED') {
              <span class="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase">
                PAUSED
              </span>
            }
          </div>
          <p class="text-sm text-slate-400">{{ auction()?.title || 'Select or create an auction session' }}</p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- Sound Mute Toggle -->
          <button
            (click)="muted.set(!muted())"
            class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5"
          >
            <lucide-icon [img]="muted() ? VolumeXIcon : Volume2Icon" class="w-4 h-4"></lucide-icon>
            {{ muted() ? 'Muted' : 'Sound On' }}
          </button>

          @if (auth.isAdmin() && auction()) {
            <button
              (click)="toggleAutoNext()"
              class="px-3 py-2 rounded-xl border text-xs font-semibold"
              [ngClass]="auction().auto_next_player ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-300'"
            >
              Auto-Next: {{ auction().auto_next_player ? 'ON' : 'OFF' }}
            </button>
          }

          @if (auth.isAdmin()) {
            <button
              (click)="createAuctionModal.set(true)"
              class="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase"
            >
              + New Session
            </button>
          }
        </div>
      </div>

      @if (bannerMsg()) {
        <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">{{ bannerMsg() }}</div>
      }
      @if (errorMsg()) {
        <div class="px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">{{ errorMsg() }}</div>
      }

      @if (auction()) {
        <!-- SOLD / UNSOLD Stamp Overlay -->
        @if (resultStamp()) {
          <div class="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-black/50 backdrop-blur-xs">
            <div
              class="animate-sold-stamp px-10 py-6 rounded-3xl border-4 text-center shadow-2xl"
              [ngClass]="resultStamp()?.type === 'SOLD' ? 'bg-emerald-950/95 border-emerald-400 text-emerald-300' : 'bg-rose-950/95 border-rose-400 text-rose-300'"
            >
              <div class="font-display text-6xl font-bold tracking-widest uppercase">{{ resultStamp()?.type }}!</div>
              <div class="text-lg font-semibold text-white mt-1">{{ resultStamp()?.player }}</div>
              @if (resultStamp()?.team) {
                <div class="text-sm text-amber-300 mt-1">
                  To {{ resultStamp()?.team }} for \${{ resultStamp()?.price?.toLocaleString() }}
                </div>
              }
            </div>
          </div>
        }

        <div class="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <!-- Center Stage: Active Player Card + Bidding Controls -->
          <div class="xl:col-span-8 space-y-5">
            <div class="rounded-3xl arena-card-surface p-6 relative overflow-hidden">
              @if (auction().current_lot; as lot) {
                <div class="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                  <!-- Large Player Card -->
                  <div class="md:col-span-5 flex justify-center">
                    <app-player-card [player]="lot.player"></app-player-card>
                  </div>

                  <!-- Live Bid Telemetry & Controls -->
                  <div class="md:col-span-7 space-y-4">
                    <!-- Timer Bar -->
                    <div class="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800">
                      <div class="flex items-center justify-between text-xs mb-2">
                        <span class="uppercase tracking-wider text-slate-400 font-semibold">Lot #{{ lot.lot_order }} Countdown</span>
                        <span
                          class="font-display text-2xl font-bold"
                          [ngClass]="timerSeconds() <= 5 ? 'text-rose-400 animate-pulse' : 'text-emerald-400'"
                        >
                          {{ timerSeconds() }}s
                        </span>
                      </div>
                      <div class="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          class="h-full transition-all duration-1000"
                          [ngClass]="timerSeconds() <= 5 ? 'bg-rose-500' : 'bg-gradient-to-r from-emerald-500 to-amber-400'"
                          [style.width.%]="timerPercent()"
                        ></div>
                      </div>
                    </div>

                    <!-- Current Highest Bid Banner -->
                    <div class="grid grid-cols-2 gap-3" [class.animate-bid-flash]="bidFlash()">
                      <div class="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
                        <div class="text-[11px] uppercase tracking-wider text-slate-400">Base Price</div>
                        <div class="font-display text-2xl font-bold text-slate-200 mt-0.5">
                          \${{ lot.base_price.toLocaleString() }}
                        </div>
                      </div>
                      <div class="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/80 to-slate-900 border border-emerald-500/40">
                        <div class="text-[11px] uppercase tracking-wider text-emerald-300">Current Highest Bid</div>
                        <div class="font-display text-3xl font-bold text-amber-300 mt-0.5">
                          \${{ (lot.current_bid || lot.base_price).toLocaleString() }}
                        </div>
                        <div class="text-xs text-white font-semibold mt-1">
                          {{ lot.highest_team_name ? 'Leading: ' + lot.highest_team_name : 'Opening Bid Pending' }}
                        </div>
                      </div>
                    </div>

                    <!-- Bidding Controls (Managers & Admins) -->
                    @if (auth.isManager() || auth.isAdmin()) {
                      <div class="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <span class="text-xs font-bold uppercase tracking-wider text-slate-300">Place Bid</span>
                          <select
                            [(ngModel)]="selectedBidTeamId"
                            class="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                          >
                            @for (t of biddableTeams(); track t.team_id) {
                              <option [value]="t.team_id">{{ t.name }} (Rem: \${{ t.remaining_budget.toLocaleString() }})</option>
                            }
                          </select>
                        </div>

                        <div class="flex flex-wrap gap-2">
                          <button
                            (click)="submitBid(nextMinBid())"
                            [disabled]="!selectedBidTeamId || auction().status !== 'LIVE'"
                            class="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-bold text-sm shadow-lg disabled:opacity-40"
                          >
                            Bid \${{ nextMinBid().toLocaleString() }}
                          </button>
                          <button
                            (click)="submitBid(nextMinBid() + auction().min_bid_increment)"
                            [disabled]="!selectedBidTeamId || auction().status !== 'LIVE'"
                            class="py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm disabled:opacity-40"
                          >
                            +2x (\${{ (nextMinBid() + auction().min_bid_increment).toLocaleString() }})
                          </button>
                        </div>

                        <div class="flex gap-2">
                          <input
                            [(ngModel)]="customBidAmount"
                            type="number"
                            placeholder="Custom bid amount..."
                            class="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                          />
                          <button
                            (click)="submitBid(customBidAmount)"
                            [disabled]="!customBidAmount || !selectedBidTeamId || auction().status !== 'LIVE'"
                            class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white disabled:opacity-40"
                          >
                            Custom Bid
                          </button>
                        </div>
                      </div>
                    }

                    <!-- Admin Auctioneer Controls -->
                    @if (auth.isAdmin()) {
                      <div class="flex flex-wrap gap-2 pt-1">
                        @if (auction().status === 'LIVE') {
                          <button (click)="pauseAuction()" class="px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-bold">Pause</button>
                        } @else if (auction().status === 'PAUSED') {
                          <button (click)="resumeAuction()" class="px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold">Resume</button>
                        }
                        <button
                          (click)="sellLot()"
                          [disabled]="!lot.highest_team_id"
                          class="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold uppercase disabled:opacity-40"
                        >
                          Hammer: SOLD
                        </button>
                        <button
                          (click)="unsoldLot()"
                          class="px-4 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 hover:bg-rose-500/30 text-rose-300 text-xs font-bold uppercase"
                        >
                          Mark UNSOLD
                        </button>
                        <button
                          (click)="skipLot()"
                          class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                        >
                          Skip Player
                        </button>
                      </div>
                    }
                  </div>
                </div>
              } @else {
                <!-- Idle / Ready State -->
                <div class="py-12 text-center space-y-4">
                  <div class="font-display text-2xl font-bold uppercase text-white">No Player Currently on the Block</div>
                  <p class="text-sm text-slate-400">
                    {{ auction().queued_lots.length }} players remaining in queue ({{ auction().completed_count }} / {{ auction().total_lots }} processed).
                  </p>
                  @if (auth.isAdmin() && auction().queued_lots.length > 0) {
                    <button
                      (click)="startLot()"
                      class="px-6 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 text-slate-950 font-bold text-sm uppercase tracking-wider shadow-lg"
                    >
                      Start Next Player Lot
                    </button>
                  }
                </div>
              }
            </div>

            <!-- Team Budgets Grid -->
            <div class="rounded-2xl arena-card-surface p-5">
              <h2 class="font-display text-lg font-bold uppercase tracking-wider text-white mb-3">Team Budgets & Squad Capacity</h2>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                @for (t of auction().teams; track t.team_id) {
                  <div
                    class="p-3.5 rounded-xl bg-slate-900/75 border transition-all"
                    [ngClass]="t.is_highest_bidder || auction().current_lot?.highest_team_id === t.team_id ? 'border-amber-400 ring-2 ring-amber-400/50' : 'border-slate-800'"
                  >
                    <div class="flex items-center justify-between">
                      <div class="font-bold text-sm text-white">{{ t.name }}</div>
                      @if (t.is_highest_bidder) {
                        <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-400 text-slate-950 uppercase">TOP BID</span>
                      } @else {
                        <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300">{{ t.squad_count }} / {{ t.squad_limit }}</span>
                      }
                    </div>
                    <div class="mt-2 font-display text-xl font-bold text-amber-300">\${{ t.remaining_budget.toLocaleString() }}</div>
                    <div class="w-full h-1.5 rounded-full bg-slate-800 mt-2 overflow-hidden">
                      <div class="h-full bg-emerald-500" [style.width.%]="(t.remaining_budget / t.initial_budget) * 100"></div>
                    </div>
                  </div>
                }
              </div>
            </div>
          </div>

          <!-- Right Column: Bid Feed & Queued Players -->
          <div class="xl:col-span-4 space-y-5">
            <!-- Recent Bids -->
            <div class="rounded-2xl arena-card-surface p-5">
              <h2 class="font-display text-lg font-bold uppercase tracking-wider text-white mb-3">Live Bid Feed</h2>
              <div class="space-y-2 max-h-60 overflow-y-auto">
                @for (b of auction().recent_bids; track b.id) {
                  <div class="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <span class="font-bold text-white">{{ b.team_name }}</span>
                      @if (b.is_winning_bid) {
                        <span class="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold">HIGHEST</span>
                      }
                    </div>
                    <span class="font-display text-base font-bold text-amber-300">\${{ b.amount.toLocaleString() }}</span>
                  </div>
                } @empty {
                  <div class="py-6 text-center text-xs text-slate-500">No bids placed for current lot yet.</div>
                }
              </div>
            </div>

            <!-- Queued Players Selector -->
            <div class="rounded-2xl arena-card-surface p-5">
              <h2 class="font-display text-lg font-bold uppercase tracking-wider text-white mb-3">
                Queued Players ({{ auction().queued_lots.length }})
              </h2>
              <div class="space-y-2 max-h-96 overflow-y-auto">
                @for (q of auction().queued_lots; track q.id) {
                  <div class="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0">
                      <div class="font-semibold text-white truncate">{{ q.player?.full_name }}</div>
                      <div class="text-slate-400">{{ q.player?.position }} • OVR {{ q.player?.overall_rating }} • \${{ q.base_price.toLocaleString() }}</div>
                    </div>
                    @if (auth.isAdmin() && !auction().current_lot) {
                      <button
                        (click)="startLot(q.id)"
                        class="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 font-bold text-[11px] shrink-0 transition-colors"
                      >
                        Call
                      </button>
                    }
                  </div>
                }
              </div>
            </div>
          </div>
        </div>
      }

      <!-- Create Auction Session Modal -->
      @if (createAuctionModal()) {
        <div class="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div class="w-full max-w-md rounded-2xl arena-card-surface p-6 space-y-4">
            <h2 class="font-display text-2xl font-bold uppercase text-white">Create Auction Session</h2>
            <div class="space-y-3 text-sm">
              <div>
                <label class="block text-xs text-slate-400 mb-1">Auction Title</label>
                <input [(ngModel)]="newAuctionTitle" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Min Increment ($)</label>
                  <input [(ngModel)]="newMinInc" type="number" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-400 mb-1">Countdown (sec)</label>
                  <input [(ngModel)]="newCountdown" type="number" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
                </div>
              </div>
            </div>
            <div class="flex justify-end gap-2">
              <button (click)="createAuctionModal.set(false)" class="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs">Cancel</button>
              <button (click)="createAuction()" class="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs">Create & Queue Players</button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class LiveAuctionComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);

  Volume2Icon = Volume2;
  VolumeXIcon = VolumeX;

  auction = signal<any>(null);
  timerSeconds = signal(0);
  muted = signal(false);
  bidFlash = signal(false);
  resultStamp = signal<{ type: 'SOLD' | 'UNSOLD'; player: string; team?: string; price?: number } | null>(null);
  bannerMsg = signal('');
  errorMsg = signal('');

  createAuctionModal = signal(false);
  newAuctionTitle = 'Mid-Season Draft Auction';
  newMinInc = 50000;
  newCountdown = 30;

  selectedBidTeamId = '';
  customBidAmount: number | null = null;

  private ws?: WebSocket;
  private tickInterval?: any;

  biddableTeams = computed(() => {
    const a = this.auction();
    if (!a?.teams) return [];
    if (this.auth.isAdmin()) return a.teams;
    const uid = this.auth.currentUser()?.id;
    return a.teams.filter((t: any) => t.manager_id === uid);
  });

  nextMinBid = computed(() => {
    const a = this.auction();
    const lot = a?.current_lot;
    if (!lot) return 0;
    return lot.current_bid ? lot.current_bid + a.min_bid_increment : lot.base_price;
  });

  timerPercent = computed(() => {
    const total = this.auction()?.countdown_seconds || 30;
    return Math.min(100, Math.max(0, (this.timerSeconds() / total) * 100));
  });

  constructor() {
    effect(() => {
      const tId = this.ctx.activeTournamentId();
      if (tId) this.loadAuction(tId);
    });
  }

  ngOnInit(): void {
    this.tickInterval = setInterval(() => {
      if (this.auction()?.status === 'LIVE' && this.timerSeconds() > 0) {
        this.timerSeconds.update((v) => Math.max(0, v - 1));
      }
    }, 1000);
  }

  ngOnDestroy(): void {
    this.ws?.close();
    if (this.tickInterval) clearInterval(this.tickInterval);
  }

  loadAuction(tournamentId: string): void {
    this.api.get<any[]>('/auctions', { tournament_id: tournamentId }).subscribe((list) => {
      if (list.length > 0) {
        this.applySnapshot(list[0]);
        this.connectWs(list[0].id);
      } else {
        this.auction.set(null);
      }
    });
  }

  private applySnapshot(snap: any): void {
    this.auction.set(snap);
    this.timerSeconds.set(snap.seconds_remaining || 0);
    const mine = this.biddableTeams();
    if (mine.length > 0 && !mine.some((t: any) => t.team_id === this.selectedBidTeamId)) {
      this.selectedBidTeamId = mine[0].team_id;
    }
  }

  private connectWs(auctionId: string): void {
    this.ws?.close();
    this.ws = new WebSocket(wsUrl(`/ws/auction/${auctionId}`));
    this.ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.snapshot) {
          this.applySnapshot(msg.snapshot);
        }
        if (msg.event === 'NEW_BID') {
          this.bidFlash.set(true);
          setTimeout(() => this.bidFlash.set(false), 700);
          this.playTone(680, 0.08);
        } else if (msg.event === 'LOT_SOLD' && msg.result) {
          this.showStamp('SOLD', msg.result.player_name, msg.result.team_name, msg.result.final_price);
          this.playTone(880, 0.25);
        } else if (msg.event === 'LOT_UNSOLD' && msg.result) {
          this.showStamp('UNSOLD', msg.result.player_name);
          this.playTone(260, 0.25);
        }
      } catch {
        // ignore non-json heartbeat
      }
    };
  }

  private showStamp(type: 'SOLD' | 'UNSOLD', player: string, team?: string, price?: number): void {
    this.resultStamp.set({ type, player, team, price });
    setTimeout(() => this.resultStamp.set(null), 2600);
  }

  private playTone(freq: number, duration: number): void {
    if (this.muted()) return;
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.value = 0.06;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // audio context blocked before interaction
    }
  }

  startLot(auctionPlayerId?: string): void {
    this.errorMsg.set('');
    this.api.post(`/auctions/${this.auction().id}/start-lot`, { auction_player_id: auctionPlayerId }).subscribe({
      next: (snap) => this.applySnapshot(snap),
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Cannot start lot'),
    });
  }

  submitBid(amount: number | null): void {
    if (!amount || !this.selectedBidTeamId) return;
    this.errorMsg.set('');
    this.api.post(`/auctions/${this.auction().id}/bid`, { team_id: this.selectedBidTeamId, amount }).subscribe({
      next: (snap) => {
        this.applySnapshot(snap);
        this.customBidAmount = null;
      },
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Bid rejected'),
    });
  }

  pauseAuction(): void {
    this.api.post(`/auctions/${this.auction().id}/pause`, {}).subscribe((snap) => this.applySnapshot(snap));
  }

  resumeAuction(): void {
    this.api.post(`/auctions/${this.auction().id}/resume`, {}).subscribe((snap) => this.applySnapshot(snap));
  }

  sellLot(): void {
    this.api.post(`/auctions/${this.auction().id}/sell`, {}).subscribe({
      next: (snap) => this.applySnapshot(snap),
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Cannot mark SOLD'),
    });
  }

  unsoldLot(): void {
    this.api.post(`/auctions/${this.auction().id}/unsold`, {}).subscribe((snap) => this.applySnapshot(snap));
  }

  skipLot(): void {
    this.api.post(`/auctions/${this.auction().id}/skip`, {}).subscribe((snap) => this.applySnapshot(snap));
  }

  toggleAutoNext(): void {
    const a = this.auction();
    this.api.patch(`/auctions/${a.id}/settings`, { auto_next_player: !a.auto_next_player }).subscribe((snap) => this.applySnapshot(snap));
  }

  createAuction(): void {
    this.api.post('/auctions', {
      tournament_id: this.ctx.activeTournamentId(),
      title: this.newAuctionTitle,
      min_bid_increment: this.newMinInc,
      countdown_seconds: this.newCountdown,
    }).subscribe((snap: any) => {
      this.createAuctionModal.set(false);
      this.applySnapshot(snap);
      this.connectWs(snap.id);
      this.bannerMsg.set('New auction session created!');
    });
  }
}
