import { CommonModule } from '@angular/common';
import { Component, Input, computed } from '@angular/core';
import { mediaUrl } from '../../../core/services/api.service';

export interface PlayerCardData {
  id?: string;
  player_code?: string;
  full_name: string;
  photo_url?: string | null;
  custom_card_url?: string | null;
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

let nextCardSvgId = 1;

@Component({
  selector: 'app-player-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div
      class="fut-card-wrapper relative select-none mx-auto group transition-transform duration-300 hover:-translate-y-1 hover:scale-[1.02]"
      [ngClass]="sizeClass"
    >
      @if (player.custom_card_url) {
        <div
          class="relative w-full h-full rounded-2xl overflow-hidden border-2 bg-slate-950/90 shadow-[0_18px_36px_rgba(0,0,0,0.72)] flex flex-col justify-between"
          [ngStyle]="{ 'border-color': tierStyle().metalHi }"
        >
          <img
            [src]="media(player.custom_card_url)"
            [alt]="player.full_name"
            class="w-full h-full object-contain bg-gradient-to-b from-slate-950 via-indigo-950/70 to-slate-950"
          />
          <div class="absolute top-2 left-2 right-2 flex items-center justify-between gap-1 pointer-events-none">
            <span class="px-2 py-0.5 rounded-full bg-slate-950/85 border border-white/20 text-[9px] font-bold uppercase tracking-wider backdrop-blur-sm" [ngStyle]="{ color: tierStyle().accent }">
              {{ tierStyle().label }}
            </span>
            <span class="px-1.5 py-0.5 rounded-full bg-slate-950/85 border border-white/15 text-[9px] font-mono text-white/90">
              {{ player.player_code || 'IMPORT' }}
            </span>
          </div>
          <div class="absolute bottom-2 left-2 right-2 rounded-xl bg-slate-950/88 border border-white/15 px-2.5 py-1.5 backdrop-blur-md text-center pointer-events-none">
            <div class="font-display font-bold text-xs uppercase text-white truncate">{{ player.full_name }}</div>
            <div class="text-[9.5px] font-bold uppercase tracking-wider truncate" [ngStyle]="{ color: tierStyle().accent }">
              {{ player.position }} • OVR {{ player.overall_rating }} •
              @if (player.sold_price) {
                SOLD {{ formatPrice(player.sold_price) }}
              } @else {
                VALUE {{ formatPrice(player.base_price || 100000) }}
              }
            </div>
            <div class="text-[8.5px] text-slate-300 uppercase tracking-widest truncate">
              {{ player.current_team_name || 'Auction Pool' }}
            </div>
          </div>
        </div>
      } @else {
      <!-- SVG Celestial Winged Frame + Nebula + Marble Drape + Laurel Wreaths + Hex Gem -->
      <svg
        viewBox="0 0 300 420"
        class="w-full h-full drop-shadow-[0_18px_36px_rgba(0,0,0,0.68)]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient [attr.id]="svgId + '-metal'" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" [attr.stop-color]="tierStyle().metalHi" />
            <stop offset="50%" [attr.stop-color]="tierStyle().metalMid" />
            <stop offset="100%" [attr.stop-color]="tierStyle().metalLo" />
          </linearGradient>
          <linearGradient [attr.id]="svgId + '-sky'" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" [attr.stop-color]="tierStyle().skyTop" />
            <stop offset="52%" [attr.stop-color]="tierStyle().skyMid" />
            <stop offset="100%" [attr.stop-color]="tierStyle().skyBot" />
          </linearGradient>
          <linearGradient [attr.id]="svgId + '-wing'" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" [attr.stop-color]="tierStyle().wingTop" />
            <stop offset="100%" [attr.stop-color]="tierStyle().wingBot" />
          </linearGradient>
          <linearGradient [attr.id]="svgId + '-marble'" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#f8fafc" />
            <stop offset="55%" stop-color="#dce4f2" />
            <stop offset="100%" stop-color="#b4c2dc" />
          </linearGradient>
          <radialGradient [attr.id]="svgId + '-nebula'" cx="62%" cy="32%" r="60%">
            <stop offset="0%" [attr.stop-color]="tierStyle().nebulaGlow" stop-opacity="0.55" />
            <stop offset="65%" [attr.stop-color]="tierStyle().skyMid" stop-opacity="0.2" />
            <stop offset="100%" [attr.stop-color]="tierStyle().skyTop" stop-opacity="0" />
          </radialGradient>
          <clipPath [attr.id]="svgId + '-inner-clip'">
            <polygon points="46,40 54,32 107,32 150,22 193,32 246,32 254,40 254,338 236,361 150,373 64,361 46,338" />
          </clipPath>
        </defs>

        <!-- Stepped Celestial Wing Fins (Left & Right) -->
        <g>
          <polygon points="14,84 48,72 48,214 25,204 14,102" [attr.fill]="'url(#' + svgId + '-wing)'" [attr.stroke]="tierStyle().wingGlow" stroke-width="1.3" />
          <polygon points="22,56 49,46 49,226 29,216 22,73" [attr.fill]="'url(#' + svgId + '-wing)'" [attr.stroke]="tierStyle().wingGlow" stroke-width="1.4" />
          <line x1="25" y1="62" x2="25" y2="205" [attr.stroke]="tierStyle().metalHi" stroke-opacity="0.55" stroke-width="1" />
          <line x1="33" y1="54" x2="33" y2="210" [attr.stroke]="tierStyle().metalHi" stroke-opacity="0.35" stroke-width="0.9" />

          <polygon points="286,84 252,72 252,214 275,204 286,102" [attr.fill]="'url(#' + svgId + '-wing)'" [attr.stroke]="tierStyle().wingGlow" stroke-width="1.3" />
          <polygon points="278,56 251,46 251,226 271,216 278,73" [attr.fill]="'url(#' + svgId + '-wing)'" [attr.stroke]="tierStyle().wingGlow" stroke-width="1.4" />
          <line x1="275" y1="62" x2="275" y2="205" [attr.stroke]="tierStyle().metalHi" stroke-opacity="0.55" stroke-width="1" />
          <line x1="267" y1="54" x2="267" y2="210" [attr.stroke]="tierStyle().metalHi" stroke-opacity="0.35" stroke-width="0.9" />
        </g>

        <!-- Outer Beveled Shield + Recessed Channel -->
        <polygon
          points="35,31 47,19 102,19 150,10 198,19 253,19 265,31 265,345 242,373 150,387 58,373 35,345"
          [attr.fill]="'url(#' + svgId + '-metal)'"
          [attr.stroke]="tierStyle().metalHi"
          stroke-width="1.6"
        />
        <polygon
          points="40,35 50,25 104,25 150,15 196,25 250,25 260,35 260,342 240,367 150,381 60,367 40,342"
          [attr.fill]="tierStyle().channel"
          [attr.stroke]="tierStyle().metalLo"
          stroke-width="1.2"
        />

        <!-- Clipped Cosmic Interior + Constellations + Marble Drape -->
        <g [attr.clip-path]="'url(#' + svgId + '-inner-clip)'">
          <rect x="44" y="20" width="212" height="360" [attr.fill]="'url(#' + svgId + '-sky)'" />
          <rect x="44" y="20" width="212" height="300" [attr.fill]="'url(#' + svgId + '-nebula)'" />

          <!-- Constellations & Stars -->
          <polyline
            points="66,92 88,78 115,92 138,74 170,92 206,72 228,100 196,126 154,140"
            fill="none"
            [attr.stroke]="tierStyle().wingGlow"
            stroke-opacity="0.35"
            stroke-width="1"
          />
          <circle cx="68" cy="60" r="1.3" fill="#ffffff" opacity="0.85" />
          <circle cx="105" cy="52" r="1" fill="#ffffff" opacity="0.7" />
          <circle cx="212" cy="58" r="1.4" fill="#ffffff" opacity="0.9" />
          <circle cx="236" cy="112" r="1.1" fill="#ffffff" opacity="0.75" />
          <circle cx="80" cy="176" r="1.3" fill="#ffffff" opacity="0.8" />
          <circle cx="222" cy="166" r="1.2" fill="#ffffff" opacity="0.8" />
          <line x1="46" y1="242" x2="254" y2="122" [attr.stroke]="tierStyle().metalHi" stroke-opacity="0.28" stroke-width="2.2" />

          <!-- Flowing White-Gold Marble Silk Drape -->
          <polygon
            points="46,246 88,267 138,274 186,247 224,211 255,195 255,375 46,375"
            [attr.fill]="'url(#' + svgId + '-marble)'"
          />
          <polygon
            points="46,260 138,298 255,226 255,248 138,319 46,280"
            fill="#94a3b8"
            fill-opacity="0.28"
          />
          <polyline
            points="46,246 88,267 138,274 186,247 224,211 255,195"
            fill="none"
            [attr.stroke]="tierStyle().metalMid"
            stroke-width="2"
          />
        </g>

        <!-- Inner Crisp Metallic Border & Top Arch Sparkle -->
        <polygon
          points="46,40 54,32 107,32 150,22 193,32 246,32 254,40 254,338 236,361 150,373 64,361 46,338"
          fill="none"
          [attr.stroke]="tierStyle().metalHi"
          stroke-width="1.3"
        />
        <polygon points="150,29 152,35 158,37 152,39 150,45 148,39 142,37 148,35" [attr.fill]="tierStyle().wingGlow" />
        <circle cx="150" cy="37" r="2.2" fill="#ffffff" />

        <!-- Twin 3D Metallic Laurel Wreaths (Left & Right) -->
        <g [attr.fill]="'url(#' + svgId + '-metal)'" [attr.stroke]="tierStyle().metalLo" stroke-width="0.7">
          @for (leaf of laurelLeaves; track $index) {
            <ellipse
              [attr.cx]="leaf.x"
              [attr.cy]="leaf.y"
              rx="8.5"
              ry="3.6"
              [attr.transform]="'rotate(' + leaf.deg + ' ' + leaf.x + ' ' + leaf.y + ')'"
            />
            <ellipse
              [attr.cx]="300 - leaf.x"
              [attr.cy]="leaf.y"
              rx="8.5"
              ry="3.6"
              [attr.transform]="'rotate(' + (-leaf.deg) + ' ' + (300 - leaf.x) + ' ' + leaf.y + ')'"
            />
          }
        </g>

        <!-- Bottom-Center Hexagonal Crystal Medallion -->
        <g transform="translate(150, 377)">
          <polygon points="0,-24 21,-12 21,12 0,24 -21,12 -21,-12" [attr.fill]="'url(#' + svgId + '-metal)'" [attr.stroke]="tierStyle().metalHi" stroke-width="1.4" />
          <polygon points="0,-18 16,-9 16,9 0,18 -16,9 -16,-9" fill="#1b1f2c" [attr.stroke]="tierStyle().metalLo" stroke-width="1" />
          <polygon points="-13,-7 13,-7 0,15" fill="#2d3346" [attr.stroke]="tierStyle().metalMid" stroke-opacity="0.65" stroke-width="0.9" />
          <text x="0" y="3.5" text-anchor="middle" font-size="9.5" font-weight="800" [attr.fill]="tierStyle().metalHi">
            #{{ player.jersey_number || 10 }}
          </text>
        </g>
      </svg>

      <!-- Foreground Card Content Overlay Aligned to Inner Canvas -->
      <div class="absolute inset-0 pointer-events-none flex flex-col justify-between pt-[10.5%] pb-[20%] px-[18%]">
        <!-- Top Category Tier & Code -->
        <div class="flex items-center justify-between text-[8.5px] font-bold tracking-[0.12em] uppercase">
          <span class="px-1.5 py-0.5 rounded-full bg-black/55 border border-white/15 truncate" [ngStyle]="{ color: tierStyle().accent }">
            {{ tierStyle().label }}
          </span>
          <span class="text-white/75 font-mono shrink-0 ml-1">{{ player.player_code || 'FA-NEW' }}</span>
        </div>

        <!-- Rating + Portrait Crest -->
        <div class="grid grid-cols-12 items-center gap-1.5 my-auto">
          <div class="col-span-4 rounded-xl py-1.5 px-1 bg-slate-950/60 border border-amber-200/30 flex flex-col items-center text-center backdrop-blur-[2px]">
            <span class="font-display font-bold leading-none text-white drop-shadow" [ngClass]="compact ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'">
              {{ player.overall_rating }}
            </span>
            <span class="font-display font-bold tracking-wider uppercase mt-0.5" [ngClass]="compact ? 'text-xs' : 'text-sm'" [ngStyle]="{ color: tierStyle().accent }">
              {{ player.position }}
            </span>
            <div class="w-6 h-[1px] bg-white/30 my-0.5"></div>
            <span class="text-[10px] font-bold text-white/90">#{{ player.jersey_number || 10 }}</span>
            <span class="text-[8px] uppercase tracking-wider text-white/70 truncate max-w-full">
              {{ (player.nationality || 'INTL').slice(0, 8) }}
            </span>
          </div>

          <div class="col-span-8 flex justify-center">
            @if (player.photo_url) {
              <div
                class="relative rounded-2xl overflow-hidden border-2 bg-slate-950/50 flex items-center justify-center shadow-lg"
                [ngClass]="compact ? 'w-[78px] h-[78px] sm:w-[86px] sm:h-[86px]' : 'w-[96px] h-[96px] sm:w-[108px] sm:h-[108px]'"
                [ngStyle]="{ 'border-color': tierStyle().metalHi }"
              >
                <img [src]="media(player.photo_url)" [alt]="player.full_name" class="w-full h-full object-cover" />
              </div>
            } @else {
              <div
                class="relative rounded-full border-2 bg-indigo-950/45 flex flex-col items-center justify-center shadow-inner backdrop-blur-[1px]"
                [ngClass]="compact ? 'w-[74px] h-[74px] sm:w-[82px] sm:h-[82px]' : 'w-[92px] h-[92px] sm:w-[104px] sm:h-[104px]'"
                [ngStyle]="{ 'border-color': tierStyle().metalHi }"
              >
                <span class="font-display font-bold tracking-wider drop-shadow" [ngClass]="compact ? 'text-2xl' : 'text-3xl'" [ngStyle]="{ color: tierStyle().metalHi }">
                  {{ initials() }}
                </span>
                <span class="text-[7px] uppercase tracking-widest text-white/65">BD United</span>
              </div>
            }
          </div>
        </div>

        <!-- Nameplate + Stats + Price/Team -->
        <div class="space-y-1">
          <div class="py-1 px-2 rounded-md bg-slate-950/90 border text-center" [ngStyle]="{ 'border-color': tierStyle().metalHi }">
            <div class="font-display font-bold tracking-wide uppercase text-white truncate" [ngClass]="compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'">
              {{ player.full_name }}
            </div>
          </div>

          <div class="grid grid-cols-2 gap-x-2 gap-y-0.5 px-2.5 py-1 rounded-lg bg-slate-950/85 border border-amber-200/35 text-[10px]">
            <div class="flex items-center justify-between border-r border-white/15 pr-1.5">
              <span class="font-bold text-white">{{ player.pace }}</span>
              <span class="font-semibold" [ngStyle]="{ color: tierStyle().accent }">PAC</span>
            </div>
            <div class="flex items-center justify-between pl-0.5">
              <span class="font-bold text-white">{{ player.dribbling }}</span>
              <span class="font-semibold" [ngStyle]="{ color: tierStyle().accent }">DRI</span>
            </div>
            <div class="flex items-center justify-between border-r border-white/15 pr-1.5">
              <span class="font-bold text-white">{{ player.shooting }}</span>
              <span class="font-semibold" [ngStyle]="{ color: tierStyle().accent }">SHO</span>
            </div>
            <div class="flex items-center justify-between pl-0.5">
              <span class="font-bold text-white">{{ player.defending }}</span>
              <span class="font-semibold" [ngStyle]="{ color: tierStyle().accent }">DEF</span>
            </div>
            <div class="flex items-center justify-between border-r border-white/15 pr-1.5">
              <span class="font-bold text-white">{{ player.passing }}</span>
              <span class="font-semibold" [ngStyle]="{ color: tierStyle().accent }">PAS</span>
            </div>
            <div class="flex items-center justify-between pl-0.5">
              <span class="font-bold text-white">{{ player.physical }}</span>
              <span class="font-semibold" [ngStyle]="{ color: tierStyle().accent }">PHY</span>
            </div>
          </div>

          <div class="rounded-lg bg-slate-950/85 border border-amber-200/30 px-2 py-0.5 text-center">
            <div class="text-[9.5px] font-bold tracking-wider uppercase truncate" [ngStyle]="{ color: tierStyle().accent }">
              @if (player.sold_price) {
                SOLD {{ formatPrice(player.sold_price) }}
              } @else {
                BASE {{ formatPrice(player.base_price || 100000) }}
              }
            </div>
            <div class="text-[8.5px] font-semibold text-white/90 uppercase tracking-widest truncate">
              {{ player.current_team_name || 'Auction Pool' }}
            </div>
          </div>
        </div>
      </div>
      }
    </div>
  `,
})
export class PlayerCardComponent {
  media = mediaUrl;
  readonly svgId = `arena-card-${nextCardSvgId++}`;
  @Input({ required: true }) player!: PlayerCardData;
  @Input() compact = false;

  readonly laurelLeaves = [
    { x: 25, y: 224, deg: -68 },
    { x: 24, y: 248, deg: -72 },
    { x: 26, y: 272, deg: -66 },
    { x: 30, y: 296, deg: -58 },
    { x: 37, y: 318, deg: -50 },
    { x: 47, y: 339, deg: -42 },
    { x: 60, y: 356, deg: -32 },
    { x: 77, y: 369, deg: -22 },
    { x: 97, y: 377, deg: -12 },
    { x: 118, y: 380, deg: -4 },
  ];

  get sizeClass(): string {
    return this.compact
      ? 'w-[225px] sm:w-[242px] h-[315px] sm:h-[339px]'
      : 'w-[266px] sm:w-[295px] h-[372px] sm:h-[413px]';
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
          skyTop: '#080c26',
          skyMid: '#141c52',
          skyBot: '#22185c',
          nebulaGlow: '#6d28d9',
          metalHi: '#fef3c7',
          metalMid: '#d4a544',
          metalLo: '#764c14',
          wingTop: '#14205c',
          wingBot: '#0a0e2c',
          wingGlow: '#93c5fd',
          channel: '#302270',
        };
      case 'CATEGORY_B':
        return {
          label: 'Silver Pro',
          accent: '#e2e8f0',
          skyTop: '#0a122a',
          skyMid: '#182c5c',
          skyBot: '#162244',
          nebulaGlow: '#38bdf8',
          metalHi: '#f8fafc',
          metalMid: '#a8b8ce',
          metalLo: '#4e5c76',
          wingTop: '#183066',
          wingBot: '#0c1636',
          wingGlow: '#bae6fd',
          channel: '#26386e',
        };
      case 'CATEGORY_C':
        return {
          label: 'Bronze',
          accent: '#fdba74',
          skyTop: '#120e22',
          skyMid: '#2e1c3e',
          skyBot: '#361c20',
          nebulaGlow: '#d97706',
          metalHi: '#fee2c6',
          metalMid: '#ca804a',
          metalLo: '#663418',
          wingTop: '#301c44',
          wingBot: '#140e24',
          wingGlow: '#fdba74',
          channel: '#44243e',
        };
      case 'SPECIAL':
        return {
          label: 'Celestial Icon',
          accent: '#fbbf24',
          skyTop: '#0a0a26',
          skyMid: '#201656',
          skyBot: '#341462',
          nebulaGlow: '#c026d3',
          metalHi: '#fff8d6',
          metalMid: '#e2ae48',
          metalLo: '#7a4a16',
          wingTop: '#1c2068',
          wingBot: '#0c0c30',
          wingGlow: '#c4b5fd',
          channel: '#442084',
        };
      default:
        return {
          label: 'Special Dark',
          accent: '#34d399',
          skyTop: '#060c1c',
          skyMid: '#0e223e',
          skyBot: '#0a1830',
          nebulaGlow: '#10b981',
          metalHi: '#e0f2fe',
          metalMid: '#ba9a56',
          metalLo: '#443824',
          wingTop: '#0c2a4a',
          wingBot: '#061024',
          wingGlow: '#6ee7b7',
          channel: '#103448',
        };
    }
  });
}
