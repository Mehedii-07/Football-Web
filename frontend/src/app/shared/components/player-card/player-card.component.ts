import { CommonModule } from '@angular/common';
import { Component, Input, computed } from '@angular/core';
import { mediaUrl } from '../../../core/services/api.service';

export interface PlayerCardData {
  id?: string;
  player_code?: string;
  full_name: string;
  photo_url?: string | null;
  nationality?: string;
  position: string;
  jersey_number?: number;
  category: string;
  overall_rating: number;
  base_price?: number;
  sold_price?: number | null;
  current_team_name?: string | null;
  current_team_short?: string | null;
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physical: number;
}

@Component({
  selector: 'app-player-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div
      class="fut-card-wrapper relative select-none mx-auto"
      [ngClass]="sizeClass"
    >
      <!-- Shield Card Container -->
      <div
        class="relative w-full h-full rounded-t-[26px] rounded-b-[44px] p-[2px] overflow-hidden shadow-2xl"
        [ngStyle]="{ background: tierStyle().borderGradient }"
      >
        <div
          class="relative w-full h-full rounded-t-[24px] rounded-b-[42px] overflow-hidden flex flex-col justify-between px-4 py-3"
          [ngStyle]="{ background: tierStyle().bgGradient }"
        >
          <!-- Diagonal Foil Light Overlay -->
          <div
            class="pointer-events-none absolute inset-0 opacity-20"
            style="background: repeating-linear-gradient(125deg, transparent 0px, transparent 22px, rgba(255,255,255,0.12) 22px, rgba(255,255,255,0.12) 34px);"
          ></div>

          <!-- Top Tier Pill -->
          <div class="relative z-10 flex items-center justify-between text-[10px] font-bold tracking-[0.14em] uppercase">
            <span class="px-2 py-0.5 rounded-full bg-black/50 border border-white/15" [ngStyle]="{ color: tierStyle().accent }">
              {{ tierStyle().label }}
            </span>
            <span class="text-white/75 font-mono">{{ player.player_code || 'FA-NEW' }}</span>
          </div>

          <!-- Upper Section: Rating + Position + Portrait -->
          <div class="relative z-10 grid grid-cols-12 items-center gap-1 mt-1">
            <div class="col-span-4 flex flex-col items-center text-center">
              <span class="font-display font-bold leading-none text-white drop-shadow" [ngClass]="compact ? 'text-4xl' : 'text-5xl'">
                {{ player.overall_rating }}
              </span>
              <span class="font-display font-bold tracking-wider uppercase mt-0.5" [ngClass]="compact ? 'text-base' : 'text-xl'" [ngStyle]="{ color: tierStyle().accent }">
                {{ player.position }}
              </span>
              <div class="w-8 h-[1px] bg-white/30 my-1"></div>
              <span class="text-xs font-bold text-white/90">#{{ player.jersey_number || 10 }}</span>
              <span class="text-[10px] uppercase tracking-wider text-white/70 truncate max-w-full">
                {{ (player.nationality || 'INTL').slice(0, 10) }}
              </span>
            </div>

            <div class="col-span-8 flex justify-center">
              <div
                class="relative rounded-2xl overflow-hidden border-2 bg-black/35 flex items-center justify-center shadow-inner"
                [ngClass]="compact ? 'w-24 h-24' : 'w-32 h-32'"
                [ngStyle]="{ 'border-color': tierStyle().accent }"
              >
                @if (player.photo_url) {
                  <img [src]="media(player.photo_url)" [alt]="player.full_name" class="w-full h-full object-cover" />
                } @else {
                  <div class="flex flex-col items-center justify-center text-center">
                    <span class="font-display text-3xl font-bold tracking-wider" [ngStyle]="{ color: tierStyle().accent }">
                      {{ initials() }}
                    </span>
                    <span class="text-[9px] uppercase tracking-widest text-white/60">Football Arena</span>
                  </div>
                }
              </div>
            </div>
          </div>

          <!-- Nameplate -->
          <div class="relative z-10 my-1.5 py-1.5 px-2 rounded-lg bg-black/55 border-y border-white/25 text-center">
            <div class="font-display font-bold tracking-wide uppercase text-white truncate" [ngClass]="compact ? 'text-base' : 'text-xl'">
              {{ player.full_name }}
            </div>
          </div>

          <!-- 6-Stat Grid -->
          <div class="relative z-10 grid grid-cols-2 gap-x-4 gap-y-0.5 px-2 text-xs">
            <div class="flex items-center justify-between border-r border-white/15 pr-3">
              <span class="font-bold text-white">{{ player.pace }}</span>
              <span class="text-white/70 font-medium">PAC</span>
            </div>
            <div class="flex items-center justify-between pl-1">
              <span class="font-bold text-white">{{ player.dribbling }}</span>
              <span class="text-white/70 font-medium">DRI</span>
            </div>
            <div class="flex items-center justify-between border-r border-white/15 pr-3">
              <span class="font-bold text-white">{{ player.shooting }}</span>
              <span class="text-white/70 font-medium">SHO</span>
            </div>
            <div class="flex items-center justify-between pl-1">
              <span class="font-bold text-white">{{ player.defending }}</span>
              <span class="text-white/70 font-medium">DEF</span>
            </div>
            <div class="flex items-center justify-between border-r border-white/15 pr-3">
              <span class="font-bold text-white">{{ player.passing }}</span>
              <span class="text-white/70 font-medium">PAS</span>
            </div>
            <div class="flex items-center justify-between pl-1">
              <span class="font-bold text-white">{{ player.physical }}</span>
              <span class="text-white/70 font-medium">PHY</span>
            </div>
          </div>

          <!-- Footer Price & Team -->
          <div class="relative z-10 mt-1.5 pt-1.5 border-t border-white/20 text-center">
            <div class="text-[11px] font-bold tracking-wider uppercase" [ngStyle]="{ color: tierStyle().accent }">
              @if (player.sold_price) {
                SOLD {{ formatPrice(player.sold_price) }}
              } @else {
                BASE {{ formatPrice(player.base_price || 100000) }}
              }
            </div>
            <div class="text-[10px] font-semibold text-white/85 uppercase tracking-widest truncate">
              {{ player.current_team_name || 'Auction Pool' }}
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class PlayerCardComponent {
  media = mediaUrl;
  @Input({ required: true }) player!: PlayerCardData;
  @Input() compact = false;

  get sizeClass(): string {
    return this.compact
      ? 'w-[205px] sm:w-[220px] h-[298px] sm:h-[315px]'
      : 'w-[244px] sm:w-[272px] h-[356px] sm:h-[390px]';
  }

  initials(): string {
    return (this.player.full_name || 'FA')
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('');
  }

  formatPrice(val: number): string {
    if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
    if (val >= 1_000) return `$${Math.round(val / 1_000)}K`;
    return `$${val.toLocaleString()}`;
  }

  tierStyle = computed(() => {
    switch (this.player?.category) {
      case 'CATEGORY_A':
        return {
          label: 'Gold Elite',
          accent: '#fde047',
          borderGradient: 'linear-gradient(145deg, #fef08a, #ca8a04, #fde047)',
          bgGradient: 'linear-gradient(165deg, #422c07 0%, #9a6c16 48%, #2e1d05 100%)',
        };
      case 'CATEGORY_B':
        return {
          label: 'Silver Pro',
          accent: '#e2e8f0',
          borderGradient: 'linear-gradient(145deg, #f8fafc, #64748b, #cbd5e1)',
          bgGradient: 'linear-gradient(165deg, #1e293b 0%, #64748b 50%, #0f172a 100%)',
        };
      case 'CATEGORY_C':
        return {
          label: 'Bronze',
          accent: '#fdba74',
          borderGradient: 'linear-gradient(145deg, #fed7aa, #9a3412, #ea580c)',
          bgGradient: 'linear-gradient(165deg, #2d160b 0%, #854624 50%, #1d0e07 100%)',
        };
      case 'SPECIAL':
        return {
          label: 'Legendary',
          accent: '#fbbf24',
          borderGradient: 'linear-gradient(145deg, #fde68a, #a855f7, #f59e0b)',
          bgGradient: 'linear-gradient(165deg, #1b0938 0%, #4c1d95 45%, #0f172a 100%)',
        };
      default:
        return {
          label: 'Special Dark',
          accent: '#34d399',
          borderGradient: 'linear-gradient(145deg, #34d399, #0f172a, #10b981)',
          bgGradient: 'linear-gradient(165deg, #061224 0%, #0f293a 52%, #050a14 100%)',
        };
    }
  });
}
