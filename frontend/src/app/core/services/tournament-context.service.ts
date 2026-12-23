import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { LiveSyncService } from './live-sync.service';

export interface TournamentSummary {
  id: string;
  name: string;
  logo_url?: string;
  description?: string;
  start_date: string;
  end_date: string;
  venue: string;
  number_of_teams: number;
  squad_size: number;
  format: string;
  auction_budget: number;
  status: string;
  head_to_head_tiebreaker: boolean;
  rules_config?: {
    enable_category_budget_cap?: boolean;
    category_a_share_percent?: number;
    category_bcd_share_percent?: number;
  };
}

export interface NotificationItem {
  id: string;
  tournament_id?: string;
  event_type: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

@Injectable({ providedIn: 'root' })
export class TournamentContextService {
  private api = inject(ApiService);
  private liveSync = inject(LiveSyncService);

  readonly tournaments = signal<TournamentSummary[]>([]);
  readonly activeTournamentId = signal<string>(localStorage.getItem('fa_active_tournament') || '');
  readonly notifications = signal<NotificationItem[]>([]);
  readonly accentTheme = signal<'emerald' | 'gold' | 'crimson'>(
    (localStorage.getItem('fa_accent_theme') as 'emerald' | 'gold' | 'crimson') || 'emerald'
  );

  constructor() {
    effect(() => {
      const tick = this.liveSync.tournamentsTick();
      if (tick > 0) {
        this.loadTournaments();
      }
    });
  }

  readonly activeTournament = computed(() => {
    const id = this.activeTournamentId();
    return this.tournaments().find((t) => t.id === id) || this.tournaments()[0] || null;
  });

  readonly unreadCount = computed(() => this.notifications().filter((n) => !n.is_read).length);

  loadTournaments(preferredId?: string): void {
    this.api.get<TournamentSummary[]>('/tournaments').subscribe({
      next: (list) => {
        this.tournaments.set(list);
        if (preferredId && list.some((t) => t.id === preferredId)) {
          this.setActiveTournament(preferredId);
          return;
        }
        const current = this.activeTournamentId();
        if ((!current || !list.some((t) => t.id === current)) && list.length > 0) {
          this.setActiveTournament(list[0].id);
        } else if (list.length === 0) {
          this.activeTournamentId.set('');
          localStorage.removeItem('fa_active_tournament');
          this.notifications.set([]);
        } else if (list.length > 0) {
          this.loadNotifications(this.activeTournamentId());
        }
      },
    });
  }

  setActiveTournament(id: string): void {
    this.activeTournamentId.set(id);
    localStorage.setItem('fa_active_tournament', id);
    this.loadNotifications(id);
  }

  loadNotifications(tournamentId?: string): void {
    this.api.get<NotificationItem[]>('/notifications', { tournament_id: tournamentId || this.activeTournamentId() }).subscribe({
      next: (list) => this.notifications.set(list),
    });
  }

  setTheme(theme: 'emerald' | 'gold' | 'crimson'): void {
    this.accentTheme.set(theme);
    localStorage.setItem('fa_accent_theme', theme);
  }
}
