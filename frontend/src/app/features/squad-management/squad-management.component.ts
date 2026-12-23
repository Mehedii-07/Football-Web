import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';
import { PlayerCardComponent } from '../../shared/components/player-card/player-card.component';

interface PitchSlot {
  slot: string;
  x: number; // percentage
  y: number; // percentage
}

const FORMATIONS: Record<string, PitchSlot[]> = {
  '4-3-3': [
    { slot: 'GK', x: 50, y: 88 },
    { slot: 'LB', x: 16, y: 70 }, { slot: 'LCB', x: 38, y: 73 }, { slot: 'RCB', x: 62, y: 73 }, { slot: 'RB', x: 84, y: 70 },
    { slot: 'LCM', x: 26, y: 48 }, { slot: 'CDM', x: 50, y: 53 }, { slot: 'RCM', x: 74, y: 48 },
    { slot: 'LW', x: 20, y: 22 }, { slot: 'ST', x: 50, y: 16 }, { slot: 'RW', x: 80, y: 22 },
  ],
  '4-2-3-1': [
    { slot: 'GK', x: 50, y: 88 },
    { slot: 'LB', x: 16, y: 72 }, { slot: 'LCB', x: 38, y: 74 }, { slot: 'RCB', x: 62, y: 74 }, { slot: 'RB', x: 84, y: 72 },
    { slot: 'LDM', x: 36, y: 55 }, { slot: 'RDM', x: 64, y: 55 },
    { slot: 'LAM', x: 22, y: 34 }, { slot: 'CAM', x: 50, y: 34 }, { slot: 'RAM', x: 78, y: 34 },
    { slot: 'ST', x: 50, y: 15 },
  ],
  '4-4-2': [
    { slot: 'GK', x: 50, y: 88 },
    { slot: 'LB', x: 16, y: 72 }, { slot: 'LCB', x: 38, y: 74 }, { slot: 'RCB', x: 62, y: 74 }, { slot: 'RB', x: 84, y: 72 },
    { slot: 'LM', x: 18, y: 46 }, { slot: 'LCM', x: 39, y: 49 }, { slot: 'RCM', x: 61, y: 49 }, { slot: 'RM', x: 82, y: 46 },
    { slot: 'LST', x: 37, y: 20 }, { slot: 'RST', x: 63, y: 20 },
  ],
  '3-5-2': [
    { slot: 'GK', x: 50, y: 88 },
    { slot: 'LCB', x: 26, y: 73 }, { slot: 'CB', x: 50, y: 75 }, { slot: 'RCB', x: 74, y: 73 },
    { slot: 'LWB', x: 14, y: 48 }, { slot: 'LCM', x: 34, y: 52 }, { slot: 'CAM', x: 50, y: 39 }, { slot: 'RCM', x: 66, y: 52 }, { slot: 'RWB', x: 86, y: 48 },
    { slot: 'LST', x: 37, y: 18 }, { slot: 'RST', x: 63, y: 18 },
  ],
};

@Component({
  selector: 'app-squad-management',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
            {{ auth.isManager() ? 'My Team &' : 'Squad &' }} <span class="text-emerald-400">Formation Builder</span>
          </h1>
          <p class="text-sm text-slate-400">
            {{ auth.isManager() ? 'Manage your own team lineup, budget, and jump directly into live auction bidding.' : 'Arrange players on the tactical pitch, review purchase values, and save lineups.' }}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          @if (auth.isAdmin()) {
            <select
              [(ngModel)]="selectedTeamId"
              (ngModelChange)="loadTeamDetail($event)"
              class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
            >
              @for (t of teams(); track t.id) {
                <option [value]="t.id">{{ t.name }}</option>
              }
            </select>
          } @else if (detail(); as d) {
            <span class="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs font-bold text-emerald-300">
              Own Team: {{ d.name }}
            </span>
          }
          <select
            [(ngModel)]="selectedFormation"
            class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-emerald-300 font-bold"
          >
            <option value="4-3-3">4-3-3</option>
            <option value="4-2-3-1">4-2-3-1</option>
            <option value="4-4-2">4-4-2</option>
            <option value="3-5-2">3-5-2</option>
          </select>
          @if (canEditTeam()) {
            <button (click)="saveFormation()" class="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase">
              Save XI
            </button>
          }
          <a routerLink="/auction-ground" class="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs uppercase">
            Bid in Auction →
          </a>
        </div>
      </div>

      @if (toast()) {
        <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">{{ toast() }}</div>
      }

      @if (detail(); as d) {
        <div class="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <!-- Interactive Pitch Formation Canvas -->
          <div class="xl:col-span-7 rounded-3xl arena-card-surface p-5">
            <div class="flex items-center justify-between mb-3">
              <div class="text-sm font-bold text-white">{{ d.name }} • Tactical Pitch ({{ selectedFormation }})</div>
              <div class="text-xs text-amber-300">Remaining Budget: \${{ d.remaining_budget.toLocaleString() }}</div>
            </div>

            <div
              class="relative w-full aspect-[4/5] max-h-[560px] rounded-2xl overflow-hidden border-2 border-emerald-400/40 select-none"
              style="background: repeating-linear-gradient(180deg, #064e3b 0px, #064e3b 48px, #065f46 48px, #065f46 96px);"
            >
              <!-- Pitch Lines -->
              <div class="absolute inset-4 border border-white/25 rounded-lg pointer-events-none"></div>
              <div class="absolute top-1/2 left-4 right-4 h-[1px] bg-white/25 pointer-events-none"></div>
              <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-28 h-28 rounded-full border border-white/25 pointer-events-none"></div>
              <div class="absolute bottom-4 left-1/2 -translate-x-1/2 w-48 h-20 border border-white/25 border-b-0 pointer-events-none"></div>
              <div class="absolute top-4 left-1/2 -translate-x-1/2 w-48 h-20 border border-white/25 border-t-0 pointer-events-none"></div>

              @for (node of pitchNodes(); track node.slot) {
                <div
                  class="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer group"
                  [style.left.%]="node.x"
                  [style.top.%]="node.y"
                  (click)="activeSlot.set(node.slot)"
                >
                  <div
                    class="w-12 h-12 rounded-full border-2 flex flex-col items-center justify-center shadow-lg transition-transform group-hover:scale-110"
                    [ngClass]="activeSlot() === node.slot ? 'bg-amber-400 text-slate-950 border-white' : playerInSlot(node.slot) ? 'bg-slate-950/90 text-white border-emerald-400' : 'bg-slate-900/70 text-slate-400 border-dashed border-slate-500'"
                  >
                    <span class="text-[10px] font-bold leading-none">{{ node.slot }}</span>
                    <span class="text-xs font-display font-bold leading-tight">
                      {{ playerInSlot(node.slot)?.overall_rating || '+' }}
                    </span>
                  </div>
                  <div class="mt-1 px-2 py-0.5 rounded bg-black/75 text-[10px] font-semibold text-white max-w-[90px] truncate">
                    {{ playerInSlot(node.slot)?.full_name || 'Assign' }}
                  </div>
                </div>
              }
            </div>
          </div>

          <!-- Squad Roster & Slot Assignment -->
          <div class="xl:col-span-5 rounded-2xl arena-card-surface p-5 space-y-4">
            <div class="flex items-center justify-between">
              <h2 class="font-display text-xl font-bold uppercase text-white">Squad Roster ({{ d.squad?.length || 0 }})</h2>
              @if (activeSlot()) {
                <span class="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-xs font-bold">
                  Assigning Slot: {{ activeSlot() }}
                </span>
              }
            </div>

            <div class="space-y-2 max-h-[500px] overflow-y-auto">
              @for (p of d.squad; track p.id) {
                <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div class="font-bold text-white">{{ p.full_name }}</div>
                    <div class="text-slate-400">{{ p.position }} • OVR {{ p.overall_rating }} • Slot: <span class="text-emerald-300">{{ p.assigned_slot || 'Bench' }}</span></div>
                    <div class="text-amber-300 font-semibold mt-0.5">Paid: \${{ p.purchase_price.toLocaleString() }}</div>
                  </div>
                  @if (activeSlot() && canEditTeam()) {
                    <button
                      (click)="assignPlayerToSlot(p.player_id, activeSlot()!)"
                      class="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold text-[11px]"
                    >
                      Place in {{ activeSlot() }}
                    </button>
                  }
                </div>
              } @empty {
                <div class="py-10 text-center text-xs text-slate-500">No players signed yet. Bid in the Live Auction!</div>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class SquadManagementComponent implements OnInit {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);

  teams = signal<any[]>([]);
  detail = signal<any>(null);
  selectedTeamId = '';
  selectedFormation = '4-3-3';
  activeSlot = signal<string | null>('ST');
  toast = signal('');

  slotAssignments = signal<Record<string, string>>({}); // slot -> player_id

  pitchNodes = computed(() => FORMATIONS[this.selectedFormation] || FORMATIONS['4-3-3']);

  constructor() {
    effect(() => {
      const tId = this.ctx.activeTournamentId();
      if (tId) this.loadTeams(tId);
    });
  }

  ngOnInit(): void {
    const qTeam = this.route.snapshot.queryParamMap.get('team');
    if (qTeam) this.selectedTeamId = qTeam;
  }

  canEditTeam(): boolean {
    if (this.auth.isAdmin()) return true;
    const uid = this.auth.currentUser()?.id;
    return this.auth.isManager() && !!uid && this.detail()?.manager_id === uid;
  }

  loadTeams(tId: string): void {
    this.api.get<any[]>('/teams', { tournament_id: tId }).subscribe((list) => {
      this.teams.set(list);
      if (list.length > 0) {
        if (this.auth.isManager()) {
          const own = list.find((x) => x.manager_id === this.auth.currentUser()?.id);
          if (own) {
            this.selectedTeamId = own.id;
          }
        }
        if (!this.selectedTeamId || !list.some((x) => x.id === this.selectedTeamId)) {
          this.selectedTeamId = list[0].id;
        }
        this.loadTeamDetail(this.selectedTeamId);
      }
    });
  }

  loadTeamDetail(teamId: string): void {
    this.api.get<any>(`/teams/${teamId}`, { tournament_id: this.ctx.activeTournamentId() }).subscribe((d) => {
      this.detail.set(d);
      this.selectedFormation = d.formation || '4-3-3';
      const map: Record<string, string> = {};
      for (const s of d.squad || []) {
        if (s.assigned_slot && s.is_starter && !map[s.assigned_slot]) {
          map[s.assigned_slot] = s.player_id;
        }
      }
      this.slotAssignments.set(map);
    });
  }

  playerInSlot(slot: string): any | null {
    const pid = this.slotAssignments()[slot];
    if (!pid) return null;
    return (this.detail()?.squad || []).find((p: any) => p.player_id === pid) || null;
  }

  assignPlayerToSlot(playerId: string, slot: string): void {
    const next = { ...this.slotAssignments() };
    for (const k of Object.keys(next)) {
      if (next[k] === playerId) delete next[k];
    }
    next[slot] = playerId;
    this.slotAssignments.set(next);
  }

  saveFormation(): void {
    const map = this.slotAssignments();
    const squad = this.detail()?.squad || [];
    const slots = squad.map((p: any) => {
      const assigned = Object.keys(map).find((slot) => map[slot] === p.player_id) || null;
      return {
        player_id: p.player_id,
        assigned_slot: assigned || p.position,
        is_starter: !!assigned,
      };
    });
    this.api.put(`/teams/${this.selectedTeamId}/formation?tournament_id=${this.ctx.activeTournamentId()}`, {
      formation: this.selectedFormation,
      slots,
    }).subscribe((d) => {
      this.detail.set(d);
      this.toast.set('Formation & starting XI saved to database!');
    });
  }
}
