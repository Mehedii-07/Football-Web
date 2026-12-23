import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { ApiService } from '../../core/services/api.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="space-y-6">
      <div>
        <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
          Reports & <span class="text-emerald-400">Exports</span>
        </h1>
        <p class="text-sm text-slate-400">Generate tournament-branded PDF, CSV, and Excel reports from live database records.</p>
      </div>

      @if (downloading()) {
        <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">
          Preparing {{ downloading() }}...
        </div>
      }

      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        @for (r of reportTypes; track r.key) {
          <div class="rounded-2xl arena-card-surface p-5 flex flex-col justify-between gap-4">
            <div>
              <h2 class="font-display text-lg font-bold text-white">{{ r.title }}</h2>
              <p class="text-xs text-slate-400 mt-1">{{ r.desc }}</p>
            </div>
            <div class="flex gap-2">
              <button (click)="download(r.key, 'pdf')" class="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs">PDF</button>
              <button (click)="download(r.key, 'csv')" class="flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs">CSV</button>
              <button (click)="download(r.key, 'xlsx')" class="flex-1 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs">Excel</button>
            </div>
          </div>
        }
      </div>
    </div>
  `,
})
export class ReportsComponent {
  private api = inject(ApiService);
  private ctx = inject(TournamentContextService);
  downloading = signal('');

  reportTypes = [
    { key: 'players', title: 'Player Registration', desc: 'Complete player roster, ratings, base prices, and status.' },
    { key: 'squads', title: 'Team Squads', desc: 'Team-by-team squad composition, slots, and purchase prices.' },
    { key: 'auction', title: 'Auction Results', desc: 'Lot-by-lot SOLD and UNSOLD outcomes with winning teams.' },
    { key: 'auction_spending', title: 'Auction Spending', desc: 'Franchise budget utilization, spent vs remaining.' },
    { key: 'matches', title: 'Match Results', desc: 'Complete fixture list, scores, dates, and venues.' },
    { key: 'standings', title: 'League Standings', desc: 'Official points table with MP, W, D, L, GD, PTS, and form.' },
    { key: 'statistics', title: 'Player Statistics', desc: 'Goals, assists, clean sheets, MOTM, and cards.' },
    { key: 'summary', title: 'Tournament Summary', desc: 'Executive overview of key tournament metrics.' },
  ];

  download(reportType: string, fmt: 'pdf' | 'csv' | 'xlsx'): void {
    const tId = this.ctx.activeTournamentId();
    if (!tId) return;
    this.downloading.set(`${reportType}.${fmt}`);
    this.api.downloadBlob(`/reports/${reportType}/export`, { tournament_id: tId, fmt }).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `football_arena_${reportType}.${fmt}`;
        a.click();
        URL.revokeObjectURL(url);
        this.downloading.set('');
      },
      error: () => this.downloading.set(''),
    });
  }
}
