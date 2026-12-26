import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Coins, Eye, Gavel, Headphones, LucideAngularModule, Maximize2, Mic, MicOff, PhoneCall, PhoneOff, ShieldCheck, Shuffle, Users, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-angular';
import { ApiService, mediaUrl, wsUrl } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';
import { VoiceCallService } from '../../core/services/voice-call.service';
import { PlayerCardComponent } from '../../shared/components/player-card/player-card.component';

@Component({
  selector: 'app-auction-ground',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, PlayerCardComponent, LucideAngularModule],
  template: `
    <div class="space-y-5 relative">
      <!-- Broadcast Ground Header (Glassmorphism + Official Crest) -->
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl arena-glass px-4 sm:px-5 py-4">
        <div class="flex items-center gap-3">
          <img
            src="/bd-united-logo.jpg"
            alt="BD United Arena"
            class="w-12 h-12 rounded-2xl object-cover border border-amber-400/60 shadow-lg shadow-emerald-500/25 shrink-0"
          />
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wider text-white">
                9D Auction <span class="text-amber-400">Ground</span>
              </h1>
              @if (auction()?.status === 'LIVE') {
                <span class="px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[11px] font-bold uppercase animate-pulse">
                  ● LIVE ON AIR
                </span>
              } @else if (auction()?.status === 'PAUSED') {
                <span class="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase">
                  PAUSED
                </span>
              } @else {
                <span class="px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[11px] font-bold uppercase">
                  STANDBY
                </span>
              }
            </div>
            <p class="text-xs text-slate-400 truncate">
              {{ auction()?.title || 'Live Stadium Auction Stage' }} •
              <span class="text-emerald-400 font-semibold">
                @if (auth.isAdmin()) {
                  Admin Master Control
                } @else if (auth.isManager()) {
                  Captain Bidding Mode ({{ myCaptainTeam()?.name || 'Assigned Team' }})
                } @else {
                  Spectator Broadcast View
                }
              </span>
            </p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- Multi-User Live Presence Indicator -->
          <div
            class="px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5"
            [ngClass]="wsConnected() ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-amber-500/15 border-amber-500/40 text-amber-300'"
          >
            <lucide-icon [img]="wsConnected() ? WifiIcon : WifiOffIcon" class="w-3.5 h-3.5"></lucide-icon>
            <span>{{ wsConnected() ? 'Live Sync' : 'Reconnecting' }}</span>
            <span class="px-1.5 py-0.5 rounded bg-black/40 text-white font-mono text-[10px] flex items-center gap-1">
              <lucide-icon [img]="UsersIcon" class="w-3 h-3"></lucide-icon>
              {{ connectedUsers() }}
            </span>
          </div>

          <button
            (click)="muted.set(!muted())"
            class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5"
          >
            <lucide-icon [img]="muted() ? VolumeXIcon : Volume2Icon" class="w-4 h-4"></lucide-icon>
            <span class="hidden sm:inline">{{ muted() ? 'Muted' : 'Audio On' }}</span>
          </button>

          <button
            (click)="toggleFullscreen()"
            class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5"
          >
            <lucide-icon [img]="MaximizeIcon" class="w-4 h-4"></lucide-icon>
            <span class="hidden sm:inline">Fullscreen</span>
          </button>

          @if (auth.isAdmin()) {
            <button
              (click)="spectatorPreview.set(!spectatorPreview())"
              class="px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5"
              [ngClass]="spectatorPreview() ? 'bg-amber-500 text-slate-950 border-amber-400' : 'bg-slate-900 text-emerald-300 border-emerald-500/40'"
            >
              <lucide-icon [img]="EyeIcon" class="w-4 h-4"></lucide-icon>
              {{ spectatorPreview() ? 'Exit Preview' : 'Spectator View' }}
            </button>
          } @else if (!auth.isAuthenticated()) {
            <a
              routerLink="/login"
              class="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase flex items-center gap-1.5"
            >
              <lucide-icon [img]="ShieldIcon" class="w-3.5 h-3.5"></lucide-icon>
              Captain / Admin Login
            </a>
          }
        </div>
      </div>

      @if (errorMsg()) {
        <div class="px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">{{ errorMsg() }}</div>
      }

      <!-- LIVE CRYSTAL-CLEAR AUDIO CALL BAR (WebRTC P2P Mesh + Echo/Noise Suppression) -->
      @if (auction()) {
        <div class="rounded-2xl arena-card-surface px-4 py-3 border border-emerald-500/30 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-3">
            <div class="flex items-center gap-2">
              <div
                class="w-9 h-9 rounded-xl flex items-center justify-center border"
                [ngClass]="voice.connected() ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-300'"
              >
                <lucide-icon [img]="PhoneCallIcon" class="w-4 h-4"></lucide-icon>
              </div>
              <div>
                <div class="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
                  <span>Live Stadium Audio Call</span>
                  @if (voice.connected()) {
                    <span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px]">HD Voice • Echo & Noise Cancelled</span>
                  }
                </div>
                <div class="text-[11px] text-slate-400">
                  {{ voice.connected() ? (voice.peers().length + 1) + ' in voice call' : 'Join live voice with Admin, Captains & Spectators' }}
                </div>
              </div>
            </div>

            <!-- Live Speakers Strip -->
            @if (voice.connected()) {
              <div class="flex flex-wrap items-center gap-1.5">
                <span
                  class="px-2.5 py-1 rounded-full text-[11px] font-bold border flex items-center gap-1 transition-all"
                  [ngClass]="voice.selfSpeaking() ? 'bg-emerald-500 text-slate-950 border-emerald-300 ring-2 ring-emerald-400/50' : 'bg-slate-900 text-emerald-300 border-emerald-500/30'"
                >
                  You {{ voice.micMuted() ? '(Muted)' : voice.selfSpeaking() ? '● Speaking' : '' }}
                </span>
                @for (vp of voice.peers(); track vp.peer_id) {
                  <span
                    class="px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all flex items-center gap-1"
                    [ngClass]="vp.speaking ? 'bg-amber-400 text-slate-950 border-amber-200 ring-2 ring-amber-300/50' : 'bg-slate-900 text-slate-200 border-slate-700'"
                  >
                    <span
                      class="w-2 h-2 rounded-full"
                      [ngClass]="vp.connectionState === 'connected' || vp.connectionState === 'completed' ? 'bg-emerald-400' : vp.connectionState === 'failed' ? 'bg-rose-400' : 'bg-amber-400'"
                    ></span>
                    {{ vp.name }} ({{ vp.role }}) {{ vp.muted ? '🔇' : vp.speaking ? '🔊' : '' }}
                  </span>
                }
              </div>
            }
          </div>

          <div class="flex flex-wrap items-center gap-2">
            @if (!voice.connected()) {
              <button
                (click)="joinVoiceCall()"
                [disabled]="voice.connecting()"
                class="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-slate-950 font-bold text-xs uppercase flex items-center gap-1.5 shadow-lg disabled:opacity-50"
              >
                <lucide-icon [img]="PhoneCallIcon" class="w-3.5 h-3.5"></lucide-icon>
                {{ voice.connecting() ? 'Connecting Mic...' : 'Join Live Audio Call' }}
              </button>
            } @else {
              @if (voice.audioBlocked()) {
                <button
                  (click)="voice.unlockAudio()"
                  class="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs uppercase animate-pulse"
                >
                  Tap to Enable Audio
                </button>
              }
              @if (!voice.listenOnly()) {
                <button
                  (click)="voice.toggleMute()"
                  class="px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5"
                  [ngClass]="voice.micMuted() ? 'bg-rose-500/20 border-rose-400 text-rose-300' : 'bg-emerald-500/20 border-emerald-400 text-emerald-300'"
                >
                  <lucide-icon [img]="voice.micMuted() ? MicOffIcon : MicIcon" class="w-3.5 h-3.5"></lucide-icon>
                  {{ voice.micMuted() ? 'Unmute Mic' : 'Mic Live' }}
                </button>
              } @else {
                <span class="px-3 py-2 rounded-xl bg-slate-900 border border-amber-500/40 text-amber-300 text-xs font-bold">
                  Listen-Only
                </span>
              }
              <button
                (click)="voice.toggleDeafen()"
                class="px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5"
                [ngClass]="voice.deafened() ? 'bg-amber-500/20 border-amber-400 text-amber-300' : 'bg-slate-900/70 border-slate-700 text-slate-200'"
              >
                <lucide-icon [img]="HeadphonesIcon" class="w-3.5 h-3.5"></lucide-icon>
                {{ voice.deafened() ? 'Speaker Off' : 'Speaker On' }}
              </button>
              <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900/70 border border-slate-700 text-[11px] text-slate-300">
                <span>Vol</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  [value]="voice.speakerVolume()"
                  (input)="onVolumeChange($event)"
                  class="w-16 accent-emerald-400 cursor-pointer"
                />
              </div>
              <button
                (click)="voice.leave()"
                class="px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs uppercase flex items-center gap-1.5"
              >
                <lucide-icon [img]="PhoneOffIcon" class="w-3.5 h-3.5"></lucide-icon>
                Leave Call
              </button>
            }
          </div>
        </div>
        @if (voice.error()) {
          <div class="px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200">{{ voice.error() }}</div>
        }
      }

      @if (auction()) {
        <!-- SOLD / UNSOLD Stamp Overlay -->
        @if (resultStamp()) {
          <div class="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div
              class="animate-sold-stamp px-8 sm:px-12 py-6 sm:py-8 rounded-3xl border-4 text-center shadow-2xl"
              [ngClass]="resultStamp()?.type === 'SOLD' ? 'bg-emerald-950/95 border-emerald-400 text-emerald-300' : 'bg-amber-950/95 border-amber-400 text-amber-300'"
            >
              <div class="font-display text-5xl sm:text-7xl font-bold tracking-widest uppercase">
                {{ resultStamp()?.type === 'SOLD' ? 'SOLD!' : 'RE-QUEUED!' }}
              </div>
              <div class="text-xl sm:text-2xl font-bold text-white mt-2">{{ resultStamp()?.player }}</div>
              @if (resultStamp()?.team) {
                <div class="text-base sm:text-lg text-amber-300 font-semibold mt-1">
                  Acquired by {{ resultStamp()?.team }} • \${{ resultStamp()?.price?.toLocaleString() }}
                </div>
              } @else {
                <div class="text-sm text-amber-200 mt-1">Moved to last card of its category</div>
              }
            </div>
          </div>
        }

        <!-- TIE-BREAK TOSS ANIMATION OVERLAY -->
        @if (tossOverlay(); as toss) {
          <div class="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div class="animate-toss-spin px-8 sm:px-12 py-7 rounded-3xl border-4 border-amber-400 bg-gradient-to-br from-slate-950 via-emerald-950 to-slate-950 text-center shadow-2xl max-w-md w-full">
              <div class="text-xs font-bold uppercase tracking-[0.25em] text-amber-300">Tie-Break Toss Winner</div>
              <div class="font-display text-5xl sm:text-6xl font-bold text-emerald-400 mt-2">{{ toss.winner_team_short }}</div>
              <div class="text-xl font-bold text-white mt-1">{{ toss.winner_team_name }}</div>
              <div class="text-xs text-slate-300 mt-2">
                Won toss among {{ toss.contenders.join(', ') }} at \${{ toss.bid_amount.toLocaleString() }}
              </div>
            </div>
          </div>
        }

        <!-- 9D FOOTBALL PITCH STADIUM DISPLAY STAGE -->
        <div
          class="arena-9d-stage football-pitch-bg rounded-3xl p-4 sm:p-6 lg:p-8 border-2 border-emerald-400/35 overflow-hidden shadow-2xl relative"
        >
          <!-- Crisp Football Pitch Chalk Markings -->
          <div class="pointer-events-none absolute inset-3 sm:inset-5 border border-white/20 rounded-2xl"></div>
          <div class="pointer-events-none absolute top-3 sm:top-5 bottom-3 sm:bottom-5 left-1/2 w-[1px] bg-white/15 hidden lg:block"></div>
          <div class="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-44 h-44 rounded-full border border-white/20"></div>
          <div class="arena-9d-floodlight left-0"></div>
          <div class="arena-9d-floodlight right-0"></div>
          <div class="arena-9d-pitch-floor"></div>

          <div class="relative z-10">
            @if (auction().current_lot; as lot) {
              <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
                <!-- 9D Floating Player Card Spotlight -->
                <div class="lg:col-span-5 flex flex-col items-center">
                  <div class="mb-3 px-4 py-1 rounded-full bg-black/70 border border-amber-400/50 text-amber-300 text-[11px] font-bold uppercase tracking-[0.2em]">
                    Lot #{{ lot.lot_order }} • {{ lot.player?.category?.replace('_', ' ') }}
                  </div>
                  <div class="animate-float-9d">
                    <app-player-card [player]="lot.player"></app-player-card>
                  </div>
                </div>

                <!-- Live Broadcast Telemetry & Captain Bidding -->
                <div class="lg:col-span-7 space-y-4">
                  <!-- Matchday Scoreboard Shot Clock (Resets to 30s on every new bid) -->
                  <div class="p-4 sm:p-5 rounded-2xl stadium-scoreboard">
                    <div class="flex items-center justify-between mb-2">
                      <div>
                        <span class="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Live Shot Clock (30s Reset / Bid)</span>
                        @if (lastBidNotice()) {
                          <div class="text-[11px] font-semibold text-emerald-300 mt-0.5">{{ lastBidNotice() }}</div>
                        }
                      </div>
                      <span
                        class="font-display text-4xl sm:text-5xl font-bold leading-none"
                        [ngClass]="timerSeconds() <= 5 ? 'text-rose-400 animate-pulse' : 'text-emerald-400'"
                      >
                        {{ timerSeconds() }}s
                      </span>
                    </div>
                    <div class="w-full h-3 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        class="h-full transition-all duration-1000"
                        [ngClass]="timerSeconds() <= 5 ? 'bg-rose-500' : 'bg-gradient-to-r from-emerald-500 to-amber-400'"
                        [style.width.%]="timerPercent()"
                      ></div>
                    </div>
                  </div>

                  <!-- Base vs Maximum / Top Bid Banner -->
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4" [class.animate-bid-flash]="bidFlash()">
                    <div class="p-4 sm:p-5 rounded-2xl bg-slate-900/85 border border-slate-800">
                      <div class="text-xs uppercase tracking-wider text-slate-400">Base Price</div>
                      <div class="font-display text-2xl sm:text-3xl font-bold text-slate-200 mt-1">\${{ lot.base_price.toLocaleString() }}</div>
                      <div class="text-xs text-slate-400 mt-1">
                        {{ lot.player?.position }} • OVR {{ lot.player?.overall_rating }} • Auto-Step: +\${{ auction().min_bid_increment.toLocaleString() }}
                      </div>
                    </div>

                    <div
                      class="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-emerald-950/90 to-slate-900 border-2"
                      [ngClass]="auction().is_tied ? 'border-amber-400' : 'border-emerald-500/60'"
                    >
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-xs uppercase tracking-wider text-emerald-300 font-bold">
                          {{ auction().is_tied ? 'TIED MAXIMUM BID (TOSS READY)' : 'Current Maximum Bid' }}
                        </span>
                        @if (lot.current_bid) {
                          <span class="px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[10px] font-bold">NEXT: \${{ nextMinBid().toLocaleString() }}</span>
                        }
                      </div>
                      <div class="font-display text-3xl sm:text-4xl font-bold text-amber-300 mt-1">
                        \${{ (lot.current_bid || lot.base_price).toLocaleString() }}
                      </div>
                      <div class="mt-2 flex flex-wrap items-center gap-2">
                        @if (lot.highest_team_name) {
                          <span class="px-2.5 py-0.5 rounded-lg text-xs font-bold text-white" [style.background]="lot.highest_team_color || '#10b981'">
                            {{ lot.highest_team_short }}
                          </span>
                          <span class="text-sm font-bold text-white">{{ lot.highest_team_name }}</span>
                        } @else {
                          <span class="text-xs text-slate-400">Awaiting Captain opening bid...</span>
                        }
                      </div>
                    </div>
                  </div>

                  <!-- CAPTAIN-ONLY BIDDING CONSOLE (Own Team Only + Auto-Increment Top Bid) -->
                  @if (auth.isManager() && myCaptainTeam(); as capTeam) {
                    <div
                      class="p-4 rounded-2xl border-2 space-y-3 transition-all"
                      [ngClass]="lot.highest_team_id === capTeam.team_id ? 'bg-gradient-to-r from-emerald-950/80 to-slate-900/90 border-emerald-400' : 'bg-gradient-to-r from-sky-950/75 to-slate-900/90 border-sky-500/50'"
                    >
                      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div class="font-bold uppercase tracking-wider flex flex-wrap items-center gap-2" [ngClass]="lot.highest_team_id === capTeam.team_id ? 'text-emerald-300' : 'text-sky-300'">
                          <span>Captain: {{ capTeam.name }} ({{ capTeam.squad_count }}/{{ capTeam.squad_limit }})</span>
                          @if (lot.highest_team_id === capTeam.team_id) {
                            <span class="px-2 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-bold">YOU HOLD TOP BID</span>
                          } @else if (lot.current_bid) {
                            <span class="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-[10px] font-bold">OUTBID — RAISE TO \${{ nextMinBid().toLocaleString() }}</span>
                          }
                        </div>
                        <div class="flex items-center gap-2">
                          <span class="text-amber-300 font-bold">Card Max Bid: \${{ capTeam.max_bid_allowed.toLocaleString() }}</span>
                          <a
                            [routerLink]="['/squad-management']"
                            [queryParams]="{ team: capTeam.team_id }"
                            class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-semibold text-[11px]"
                          >
                            My Team
                          </a>
                        </div>
                      </div>

                      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <button
                          (click)="submitBid(capTeam.team_id, nextMinBid(), false)"
                          [disabled]="auction().status !== 'LIVE' || lot.highest_team_id === capTeam.team_id || capTeam.max_bid_allowed < nextMinBid()"
                          class="py-3 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase shadow-lg disabled:opacity-40"
                        >
                          {{ lot.current_bid ? 'Auto +' + formatShortMoney(auction().min_bid_increment) : 'Open' }} (\${{ formatShortMoney(nextMinBid()) }})
                        </button>
                        <button
                          (click)="submitBid(capTeam.team_id, nextMinBid() + auction().min_bid_increment, false)"
                          [disabled]="auction().status !== 'LIVE' || lot.highest_team_id === capTeam.team_id || capTeam.max_bid_allowed < (nextMinBid() + auction().min_bid_increment)"
                          class="py-3 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs uppercase disabled:opacity-40"
                        >
                          +2x (\${{ formatShortMoney(nextMinBid() + auction().min_bid_increment) }})
                        </button>
                        <button
                          (click)="submitBid(capTeam.team_id, lot.current_bid, true)"
                          [disabled]="auction().status !== 'LIVE' || !lot.current_bid || capTeam.is_tied_top || lot.highest_team_id === capTeam.team_id || capTeam.max_bid_allowed < lot.current_bid"
                          class="py-3 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase disabled:opacity-40"
                        >
                          Match Top (Tie)
                        </button>
                        <div class="flex gap-1">
                          <input
                            [(ngModel)]="captainCustomBid"
                            type="number"
                            placeholder="Custom $"
                            class="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                          />
                          <button
                            (click)="submitBid(capTeam.team_id, captainCustomBid || 0, false)"
                            [disabled]="!captainCustomBid || auction().status !== 'LIVE'"
                            class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-xs disabled:opacity-40"
                          >
                            Go
                          </button>
                        </div>
                      </div>
                    </div>
                  }

                  <!-- Live Bid Ladder (Bid Winner Automatically at Top) -->
                  <div class="p-4 rounded-2xl bg-black/50 border border-slate-800/90">
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Live Bid Ladder (Top Bid First)</span>
                      <span class="text-[11px] font-semibold text-emerald-300">
                        Next Bid: \${{ nextMinBid().toLocaleString() }}
                      </span>
                    </div>
                    <div class="flex flex-wrap gap-2">
                      @for (b of auction().recent_bids.slice(0, 8); track b.id; let idx = $index) {
                        <div
                          class="px-3 py-1.5 rounded-xl text-xs border flex items-center gap-2 transition-all"
                          [ngClass]="b.is_winning_bid || idx === 0 ? 'bg-emerald-500/25 border-emerald-400 text-white shadow-md shadow-emerald-500/15' : 'bg-slate-900/80 border-slate-800 text-slate-300'"
                        >
                          @if (b.is_winning_bid || idx === 0) {
                            <span class="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-bold uppercase">TOP</span>
                          }
                          <span class="font-bold">{{ b.team_short }}</span>
                          @if (b.bidder_name) {
                            <span class="text-[10px] text-slate-300 hidden sm:inline">({{ b.bidder_name }})</span>
                          }
                          <span class="font-display font-bold text-amber-300">\${{ b.amount.toLocaleString() }}</span>
                        </div>
                      } @empty {
                        <span class="text-xs text-slate-500">No bids placed on this lot yet.</span>
                      }
                    </div>
                  </div>
                </div>
              </div>
            } @else {
              <div class="py-14 text-center space-y-3">
                <div class="font-display text-3xl sm:text-4xl font-bold uppercase tracking-wider text-white">9D Auction Ground Ready</div>
                <p class="text-sm text-slate-400">
                  {{ auction().queued_lots.length }} players waiting in pool • {{ auction().completed_count }} / {{ auction().total_lots }} sold
                </p>
                @if (auth.isAdmin() && !spectatorPreview() && auction().queued_lots.length > 0) {
                  <button
                    (click)="startLot()"
                    class="mt-3 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 text-slate-950 font-bold text-sm uppercase tracking-wider shadow-xl"
                  >
                    Call Next Player to Ground
                  </button>
                }
              </div>
            }
          </div>
        </div>

        <!-- ADMIN-ONLY MASTER CONTROL DECK (Hidden from Spectators & Captains) -->
        @if (auth.isAdmin() && !spectatorPreview()) {
          <div class="rounded-2xl arena-card-surface p-4 sm:p-5 border-2 border-amber-500/35 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-xs font-bold uppercase">Admin Master Control</span>
                <span class="text-xs text-slate-400">Every player must be sold; unsold cards move to the end of their category.</span>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <!-- Configurable Category A (1/3) vs B/C/D (2/3) Budget Split -->
                <div class="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-900 border border-emerald-500/30 text-xs">
                  <span class="text-slate-400">Cat A %:</span>
                  <input
                    [(ngModel)]="catAShareInput"
                    type="number"
                    step="0.01"
                    min="1"
                    max="99"
                    class="w-16 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-emerald-300 font-bold text-xs"
                  />
                  <button
                    (click)="saveCategorySplit(catAShareInput)"
                    class="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-bold text-[10px] uppercase"
                  >
                    Set
                  </button>
                  <button
                    (click)="saveCategorySplit(33.3333)"
                    class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-[10px]"
                    title="Set 1/3 for Category A & 2/3 for B/C/D"
                  >
                    1/3
                  </button>
                </div>
                <button
                  (click)="toggleAutoNext()"
                  class="px-3 py-1.5 rounded-xl border text-xs font-semibold"
                  [ngClass]="auction().auto_next_player ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-300'"
                >
                  Auto-Next: {{ auction().auto_next_player ? 'ON' : 'OFF' }}
                </button>
              </div>
            </div>

            @if (auction().current_lot; as lot) {
              <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                <div class="lg:col-span-7 space-y-2">
                  <div class="text-xs font-semibold uppercase text-slate-400">
                    Admin Quick Bid / Match Tie (\${{ nextMinBid().toLocaleString() }})
                  </div>
                  <div class="flex flex-wrap gap-2">
                    @for (t of auction().teams; track t.team_id) {
                      <div class="flex items-center gap-1">
                        <button
                          (click)="submitBid(t.team_id, nextMinBid(), false)"
                          [disabled]="auction().status !== 'LIVE' || lot.highest_team_id === t.team_id || t.max_bid_allowed < nextMinBid()"
                          class="px-3 py-2 rounded-l-xl border text-xs font-bold transition-all disabled:opacity-40"
                          [style.border-color]="t.color"
                          [ngClass]="t.is_highest_bidder ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 hover:bg-slate-800 text-white'"
                        >
                          {{ t.short_name }}
                        </button>
                        <button
                          (click)="submitBid(t.team_id, lot.current_bid, true)"
                          [disabled]="auction().status !== 'LIVE' || !lot.current_bid || t.is_tied_top || lot.highest_team_id === t.team_id || t.max_bid_allowed < lot.current_bid"
                          title="Match top bid for Tie Toss"
                          class="px-2 py-2 rounded-r-xl border border-l-0 border-slate-700 bg-amber-500/20 hover:bg-amber-500/40 text-amber-300 text-[10px] font-bold disabled:opacity-30"
                        >
                          TIE
                        </button>
                      </div>
                    }
                  </div>
                </div>

                <div class="lg:col-span-5 flex flex-wrap justify-start lg:justify-end gap-2">
                  @if (auction().is_tied) {
                    <button
                      (click)="runToss()"
                      class="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 text-xs font-bold uppercase flex items-center gap-1.5 animate-pulse"
                    >
                      <lucide-icon [img]="ShuffleIcon" class="w-4 h-4"></lucide-icon>
                      Run Tie Toss ({{ auction().tied_team_ids.length }} Teams)
                    </button>
                  }
                  @if (auction().status === 'LIVE') {
                    <button (click)="pauseAuction()" class="px-3.5 py-2.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-bold">Pause</button>
                  } @else if (auction().status === 'PAUSED') {
                    <button (click)="resumeAuction()" class="px-3.5 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold">Resume</button>
                  }
                  <button
                    (click)="sellLot()"
                    [disabled]="!lot.highest_team_id"
                    class="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold uppercase disabled:opacity-40"
                  >
                    Hammer: SOLD
                  </button>
                  <button (click)="unsoldLot()" class="px-4 py-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-bold uppercase">
                    Unsold (Last in Cat)
                  </button>
                </div>
              </div>
            } @else {
              <div class="space-y-2.5">
                <div class="flex flex-wrap items-center gap-1.5">
                  <button
                    (click)="queueCategoryFilter.set('')"
                    class="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase border"
                    [ngClass]="queueCategoryFilter() === '' ? 'bg-emerald-500 text-slate-950 border-emerald-400' : 'bg-slate-900 text-slate-300 border-slate-700'"
                  >
                    All ({{ auction().queued_lots.length }})
                  </button>
                  @for (cat of categoryTabs; track cat.key) {
                    @if (queueCategoryCount(cat.key) > 0) {
                      <button
                        (click)="queueCategoryFilter.set(cat.key)"
                        class="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase border"
                        [ngClass]="queueCategoryFilter() === cat.key ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-slate-900 text-slate-300 border-slate-700'"
                      >
                        {{ cat.short }} ({{ queueCategoryCount(cat.key) }})
                      </button>
                    }
                  }
                </div>
                <div class="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                  @for (q of filteredQueuedLots(); track q.id) {
                    <button
                      (click)="startLot(q.id)"
                      class="px-3 py-2 rounded-xl bg-slate-900 hover:bg-emerald-500 hover:text-slate-950 border border-slate-700 text-xs text-slate-200 transition-colors flex items-center gap-2"
                    >
                      @if (q.player?.custom_card_url || q.player?.card_png_url || q.player?.photo_url) {
                        <img [src]="media(q.player?.custom_card_url || q.player?.card_png_url || q.player?.photo_url)" class="w-6 h-8 rounded object-cover border border-white/20" />
                      }
                      <span>Call: <b>{{ q.player?.full_name }}</b> ({{ q.player?.category?.replace('_', ' ') }} • \${{ q.base_price.toLocaleString() }})</span>
                    </button>
                  }
                </div>
              </div>
            }
          </div>
        }

        <!-- AUCTION TEAMS TABLE BELOW (All 8 Teams, Members, Available Points & Card Maximum Bid) -->
        <div class="rounded-2xl arena-card-surface overflow-hidden border border-slate-800">
          <div class="px-4 sm:px-5 py-3.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-display text-lg sm:text-xl font-bold uppercase tracking-wider text-white">
                Tournament Teams Auction Table ({{ auction().teams.length }} Teams)
              </h2>
              <p class="text-xs text-slate-400">
                Cat A Pool: <b class="text-amber-300">{{ auction().budget_rules?.category_a_share_percent?.toFixed(2) || '33.33' }}%</b>
                • Cat B/C/D Pool: <b class="text-emerald-300">{{ auction().budget_rules?.category_bcd_share_percent?.toFixed(2) || '66.67' }}%</b>
                • Top bid winner moves to #1
              </p>
            </div>
            @if (auction().is_tied) {
              <span class="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-xs font-bold uppercase">
                Tie Detected — Toss Ready
              </span>
            }
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs sm:text-sm">
              <thead class="bg-slate-950/80 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                <tr>
                  <th class="px-4 py-3">Status</th>
                  <th class="px-4 py-3">Team</th>
                  <th class="px-4 py-3">Captain</th>
                  <th class="px-4 py-3 text-center">Members</th>
                  <th class="px-4 py-3 text-right">Available Points</th>
                  <th class="px-4 py-3 text-right">Cat A Left (1/3)</th>
                  <th class="px-4 py-3 text-right">Cat B/C/D Left (2/3)</th>
                  <th class="px-4 py-3 text-right">Card Max Bid</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800/70">
                @for (t of auction().teams; track t.team_id; let rank = $index) {
                  <tr
                    class="transition-colors"
                    [ngClass]="t.is_highest_bidder ? 'bg-emerald-500/15' : t.is_tied_top ? 'bg-amber-500/10' : 'hover:bg-slate-900/50'"
                  >
                    <td class="px-4 py-3 whitespace-nowrap">
                      @if (t.is_highest_bidder) {
                        <span class="px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold uppercase">
                          #1 TOP BID
                        </span>
                      } @else if (t.is_tied_top) {
                        <span class="px-2.5 py-1 rounded-full bg-amber-500/25 border border-amber-400 text-amber-300 text-[10px] font-bold uppercase">
                          TIED TOSS
                        </span>
                      } @else {
                        <span class="font-mono text-xs text-slate-400">#{{ rank + 1 }}</span>
                      }
                    </td>
                    <td class="px-4 py-3 whitespace-nowrap">
                      <div class="flex items-center gap-2.5">
                        <span class="px-2 py-1 rounded-lg text-[10px] font-bold text-white" [style.background]="t.color">{{ t.short_name }}</span>
                        <span class="font-bold text-white">{{ t.name }}</span>
                      </div>
                    </td>
                    <td class="px-4 py-3 text-slate-300 whitespace-nowrap">{{ t.captain_name || 'Captain' }}</td>
                    <td class="px-4 py-3 text-center whitespace-nowrap">
                      <span class="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 font-bold text-white">
                        {{ t.squad_count }} / {{ t.squad_limit }}
                      </span>
                      <span class="ml-1.5 text-[11px] text-slate-400">({{ t.remaining_slots }} left)</span>
                    </td>
                    <td class="px-4 py-3 text-right font-display text-lg font-bold text-emerald-300 whitespace-nowrap">
                      \${{ t.remaining_budget.toLocaleString() }}
                    </td>
                    <td class="px-4 py-3 text-right font-display text-base font-bold text-amber-300 whitespace-nowrap">
                      \${{ t.cat_a_remaining.toLocaleString() }}
                    </td>
                    <td class="px-4 py-3 text-right font-display text-base font-bold text-sky-300 whitespace-nowrap">
                      \${{ t.cat_bcd_remaining.toLocaleString() }}
                    </td>
                    <td class="px-4 py-3 text-right font-display text-lg font-bold text-white whitespace-nowrap">
                      \${{ t.max_bid_allowed.toLocaleString() }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>

        <!-- Up Next Queue Strip (Category-Wise & Imported Card Thumbnails) -->
        @if (auction().queued_lots.length > 0) {
          <div class="rounded-2xl arena-card-surface p-4 border border-slate-800 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="text-xs font-bold uppercase tracking-wider text-slate-400">
                Up Next in Auction Queue — Category-Wise ({{ filteredQueuedLots().length }} / {{ auction().queued_lots.length }} Cards)
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  (click)="queueCategoryFilter.set('')"
                  class="px-2.5 py-0.5 rounded-lg text-[10px] font-bold uppercase border"
                  [ngClass]="queueCategoryFilter() === '' ? 'bg-emerald-500 text-slate-950 border-emerald-400' : 'bg-slate-900 text-slate-300 border-slate-700'"
                >
                  All
                </button>
                @for (cat of categoryTabs; track cat.key) {
                  @if (queueCategoryCount(cat.key) > 0) {
                    <button
                      (click)="queueCategoryFilter.set(cat.key)"
                      class="px-2.5 py-0.5 rounded-lg text-[10px] font-bold uppercase border"
                      [ngClass]="queueCategoryFilter() === cat.key ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-slate-900 text-slate-300 border-slate-700'"
                    >
                      {{ cat.short }} ({{ queueCategoryCount(cat.key) }})
                    </button>
                  }
                }
              </div>
            </div>
            <div class="flex gap-2.5 overflow-x-auto pb-1">
              @for (q of filteredQueuedLots().slice(0, 12); track q.id) {
                <div class="shrink-0 w-48 p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs flex items-center gap-2.5">
                  @if (q.player?.custom_card_url || q.player?.card_png_url || q.player?.photo_url) {
                    <img
                      [src]="media(q.player?.custom_card_url || q.player?.card_png_url || q.player?.photo_url)"
                      class="w-10 h-14 rounded-lg object-cover border border-amber-400/30 shrink-0"
                    />
                  }
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between text-[10px] text-amber-300 font-bold">
                      <span>#{{ q.lot_order }} {{ q.player?.position }}</span>
                      <span>OVR {{ q.player?.overall_rating }}</span>
                    </div>
                    <div class="font-bold text-white truncate mt-0.5">{{ q.player?.full_name }}</div>
                    <div class="text-[9.5px] text-slate-400 uppercase truncate">{{ q.player?.category?.replace('_', ' ') }}</div>
                    <div class="text-[11px] text-emerald-300 mt-0.5">Value: \${{ q.base_price.toLocaleString() }}</div>
                  </div>
                </div>
              }
            </div>
          </div>
        }
      } @else {
        <!-- Clean Empty State When No Tournament or Auction Session Exists Yet -->
        <div class="rounded-3xl arena-card-surface p-10 text-center space-y-4">
          <div class="font-display text-3xl font-bold uppercase text-white">
            {{ ctx.activeTournamentId() ? 'No Live Auction Session Yet' : 'No Tournament Created Yet' }}
          </div>
          <p class="text-sm text-slate-400 max-w-lg mx-auto">
            @if (ctx.activeTournamentId()) {
              Create an auction session once you have added your teams and players to begin live bidding.
            } @else {
              Create a tournament first from Tournaments, then add your teams and player cards.
            }
          </p>
          @if (auth.isAdmin()) {
            <div class="flex flex-wrap justify-center gap-3 pt-2">
              @if (ctx.activeTournamentId()) {
                <button
                  (click)="createQuickAuction()"
                  class="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase"
                >
                  + Create Live Auction Now
                </button>
              } @else {
                <a
                  routerLink="/tournaments"
                  class="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase"
                >
                  Create Tournament
                </a>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class AuctionGroundComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);
  voice = inject(VoiceCallService);
  private liveSync = inject(LiveSyncService);
  media = mediaUrl;

  categoryTabs = [
    { key: 'SPECIAL', short: 'Special' },
    { key: 'CATEGORY_A', short: 'Cat A' },
    { key: 'CATEGORY_B', short: 'Cat B' },
    { key: 'CATEGORY_C', short: 'Cat C' },
    { key: 'CATEGORY_D', short: 'Cat D' },
  ];
  queueCategoryFilter = signal('');

  GavelIcon = Gavel;
  Volume2Icon = Volume2;
  VolumeXIcon = VolumeX;
  MaximizeIcon = Maximize2;
  EyeIcon = Eye;
  ShieldIcon = ShieldCheck;
  ShuffleIcon = Shuffle;
  UsersIcon = Users;
  WifiIcon = Wifi;
  WifiOffIcon = WifiOff;
  MicIcon = Mic;
  MicOffIcon = MicOff;
  PhoneCallIcon = PhoneCall;
  PhoneOffIcon = PhoneOff;
  HeadphonesIcon = Headphones;

  auction = signal<any>(null);
  timerSeconds = signal(0);
  connectedUsers = signal(1);
  wsConnected = signal(false);
  muted = signal(false);
  spectatorPreview = signal(false);
  bidFlash = signal(false);
  resultStamp = signal<{ type: 'SOLD' | 'UNSOLD'; player: string; team?: string; price?: number } | null>(null);
  tossOverlay = signal<{ winner_team_name: string; winner_team_short: string; contenders: string[]; bid_amount: number } | null>(null);
  lastBidNotice = signal('');
  errorMsg = signal('');
  captainCustomBid: number | null = null;
  catAShareInput = 33.3333;

  private ws?: WebSocket;
  private tickInterval?: any;
  private pingInterval?: any;
  private reconnectTimer?: any;
  private toneCtx?: AudioContext;
  private currentAuctionId = '';
  private destroyed = false;
  private isLotSettling = false;

  myCaptainTeam = computed(() => {
    const a = this.auction();
    const uid = this.auth.currentUser()?.id;
    if (!a?.teams || !uid) return null;
    return a.teams.find((t: any) => t.manager_id === uid) || null;
  });

  nextMinBid = computed(() => {
    const a = this.auction();
    if (!a?.current_lot) return 0;
    return a.next_min_bid ?? (a.current_lot.current_bid ? a.current_lot.current_bid + a.min_bid_increment : a.current_lot.base_price);
  });

  timerPercent = computed(() => {
    const total = this.auction()?.countdown_seconds || 30;
    return Math.min(100, Math.max(0, (this.timerSeconds() / total) * 100));
  });

  filteredQueuedLots = computed(() => {
    const lots = this.auction()?.queued_lots || [];
    const cat = this.queueCategoryFilter();
    if (!cat) return lots;
    return lots.filter((q: any) => q.player?.category === cat);
  });

  queueCategoryCount(cat: string): number {
    return (this.auction()?.queued_lots || []).filter((q: any) => q.player?.category === cat).length;
  }

  constructor() {
    effect(() => {
      this.liveSync.auctionsTick();
      const tId = this.ctx.activeTournamentId();
      if (tId) this.loadAuction(tId);
    });
  }

  ngOnInit(): void {
    this.tickInterval = setInterval(() => {
      const a = this.auction();
      if (a?.status === 'LIVE') {
        if (this.timerSeconds() > 0) {
          this.timerSeconds.update((v) => Math.max(0, v - 1));
        } else if (this.auth.isAdmin() && a.auto_next_player && a.current_lot && !this.isLotSettling) {
          this.isLotSettling = true;
          if (a.current_lot.highest_team_id) {
            this.sellLot();
          } else {
            this.unsoldLot();
          }
          setTimeout(() => (this.isLotSettling = false), 1500);
        }
      }
    }, 1000);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.voice.leave();
    this.ws?.close();
    this.toneCtx?.close().catch(() => {});
    if (this.tickInterval) clearInterval(this.tickInterval);
    if (this.pingInterval) clearInterval(this.pingInterval);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
  }

  joinVoiceCall(): void {
    const a = this.auction();
    if (!a) return;
    const name = this.auth.currentUser()?.full_name || 'Spectator';
    const role = this.auth.isAdmin() ? 'ADMIN' : this.auth.isManager() ? (this.myCaptainTeam()?.short_name || 'CAPTAIN') : 'SPECTATOR';
    this.voice.join(a.id, name, role);
  }

  onVolumeChange(event: Event): void {
    const val = parseFloat((event.target as HTMLInputElement).value);
    this.voice.setSpeakerVolume(isNaN(val) ? 1 : val);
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
    if (snap.budget_rules?.category_a_share_percent) {
      this.catAShareInput = snap.budget_rules.category_a_share_percent;
    }
    if (typeof snap.connected_users === 'number') {
      this.connectedUsers.set(Math.max(1, snap.connected_users));
    }
  }

  private connectWs(auctionId: string): void {
    if (
      this.currentAuctionId === auctionId &&
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    this.currentAuctionId = auctionId;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingInterval) clearInterval(this.pingInterval);
    this.ws?.close();
    this.ws = new WebSocket(wsUrl(`/ws/auction/${auctionId}`));
    this.ws.onopen = () => {
      this.wsConnected.set(true);
      this.pingInterval = setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send('ping');
        }
      }, 20000);
    };
    this.ws.onclose = () => {
      this.wsConnected.set(false);
      if (this.pingInterval) clearInterval(this.pingInterval);
      if (!this.destroyed && this.currentAuctionId) {
        this.reconnectTimer = setTimeout(() => this.connectWs(this.currentAuctionId), 2500);
      }
    };
    this.ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (typeof msg.connected_users === 'number') {
          this.connectedUsers.set(Math.max(1, msg.connected_users));
        }
        if (msg.snapshot) this.applySnapshot(msg.snapshot);
        if (msg.event === 'NEW_BID') {
          this.bidFlash.set(true);
          setTimeout(() => this.bidFlash.set(false), 700);
          if (msg.bid) {
            const resetSec = msg.bid.countdown_reset_to || this.auction()?.countdown_seconds || 30;
            this.timerSeconds.set(resetSec);
            this.lastBidNotice.set(
              `${msg.bid.bidder_name || 'Captain'} (${msg.bid.team_name || msg.bid.team_short}) bid $${Number(msg.bid.amount).toLocaleString()} • ${resetSec}s countdown restarted`
            );
          }
          this.playTone(680, 0.08);
        } else if (msg.event === 'LOT_STARTED') {
          this.lastBidNotice.set('New player on the block • 30s countdown started');
        } else if (msg.event === 'TOSS_RESULT' && msg.toss) {
          this.tossOverlay.set(msg.toss);
          setTimeout(() => this.tossOverlay.set(null), 2800);
          this.playTone(760, 0.2);
        } else if (msg.event === 'LOT_SOLD' && msg.result) {
          this.showStamp('SOLD', msg.result.player_name, msg.result.team_name, msg.result.final_price);
          this.playTone(880, 0.25);
        } else if (msg.event === 'LOT_UNSOLD' && msg.result) {
          this.showStamp('UNSOLD', msg.result.player_name);
          this.playTone(260, 0.25);
        }
      } catch {
        // ignore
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
      if (!this.toneCtx || this.toneCtx.state === 'closed') {
        this.toneCtx = new AudioContext();
      }
      if (this.toneCtx.state === 'suspended') {
        this.toneCtx.resume().catch(() => {});
      }
      const osc = this.toneCtx.createOscillator();
      const gain = this.toneCtx.createGain();
      osc.frequency.value = freq;
      gain.gain.value = 0.06;
      osc.connect(gain);
      gain.connect(this.toneCtx.destination);
      osc.start();
      osc.stop(this.toneCtx.currentTime + duration);
    } catch {
      // ignore
    }
  }

  createQuickAuction(): void {
    const tId = this.ctx.activeTournamentId();
    if (!tId) return;
    this.api.post('/auctions', {
      tournament_id: tId,
      title: `${this.ctx.activeTournament()?.name || 'Tournament'} Live Auction`,
      min_bid_increment: 50000,
      countdown_seconds: 30,
    }).subscribe((snap: any) => {
      this.applySnapshot(snap);
      this.connectWs(snap.id);
    });
  }

  formatShortMoney(val: number): string {
    if (!val) return '0';
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
    if (val >= 1_000) return `${Math.round(val / 1_000)}K`;
    return val.toLocaleString();
  }

  toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }

  startLot(auctionPlayerId?: string): void {
    this.errorMsg.set('');
    this.api.post(`/auctions/${this.auction().id}/start-lot`, { auction_player_id: auctionPlayerId }).subscribe({
      next: (snap) => this.applySnapshot(snap),
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Cannot start lot'),
    });
  }

  submitBid(teamId: string, amount: number, allowTie = false): void {
    if (!amount || amount <= 0) return;
    this.errorMsg.set('');
    this.api.post(`/auctions/${this.auction().id}/bid`, { team_id: teamId, amount, allow_tie: allowTie }).subscribe({
      next: (snap) => {
        this.applySnapshot(snap);
        this.captainCustomBid = null;
      },
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Bid rejected'),
    });
  }

  runToss(): void {
    this.errorMsg.set('');
    this.api.post<any>(`/auctions/${this.auction().id}/toss`, {}).subscribe({
      next: (res) => {
        if (res.snapshot) this.applySnapshot(res.snapshot);
        if (res.toss) {
          this.tossOverlay.set(res.toss);
          setTimeout(() => this.tossOverlay.set(null), 2800);
        }
      },
      error: (err) => this.errorMsg.set(err?.error?.detail || 'Toss failed'),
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

  toggleAutoNext(): void {
    const a = this.auction();
    this.api.patch(`/auctions/${a.id}/settings`, { auto_next_player: !a.auto_next_player }).subscribe((snap) => this.applySnapshot(snap));
  }

  saveCategorySplit(catAPercent: number): void {
    const a = this.auction();
    if (!a || !catAPercent || catAPercent <= 0 || catAPercent >= 100) return;
    this.catAShareInput = catAPercent;
    this.api.patch(`/auctions/${a.id}/settings`, {
      enable_category_budget_cap: true,
      category_a_share_percent: catAPercent,
    }).subscribe((snap) => this.applySnapshot(snap));
  }
}
