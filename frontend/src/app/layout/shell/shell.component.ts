import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  Calendar,
  Database,
  Eye,
  FileSpreadsheet,
  Gavel,
  GitBranch,
  History,
  IdCard,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MonitorPlay,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Trophy,
  UserCog,
  Users,
  X,
} from 'lucide-angular';
import { LucideAngularModule } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { LiveSyncService } from '../../core/services/live-sync.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';
import { ApiService } from '../../core/services/api.service';

interface NavItem {
  label: string;
  route: string;
  icon: any;
  spectatorAllowed?: boolean;
  captainAllowed?: boolean;
  adminOnly?: boolean;
}

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive, LucideAngularModule],
  template: `
    <div class="min-h-screen flex bg-[#030b08] text-slate-100">
      @if (mobileMenuOpen()) {
        <div
          class="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm lg:hidden"
          (click)="mobileMenuOpen.set(false)"
        ></div>
      }

      <!-- Sidebar Navigation (Glassmorphism) -->
      <aside
        class="fixed lg:sticky top-0 left-0 z-50 h-screen w-68 shrink-0 flex flex-col border-r border-emerald-500/25 bg-[#04140d]/75 backdrop-blur-2xl transition-transform duration-300"
        [class.-translate-x-full]="!mobileMenuOpen()"
        [class.lg:translate-x-0]="true"
      >
        <div class="h-16 px-4 flex items-center justify-between border-b border-emerald-500/20">
          <a routerLink="/auction-ground" class="flex items-center gap-3">
            <img
              src="/bd-united-logo.jpg"
              alt="BD United Arena"
              class="w-10 h-10 rounded-xl object-cover border border-amber-400/60 shadow-lg shadow-emerald-500/30"
            />
            <div>
              <div class="font-display font-bold text-lg tracking-wider uppercase leading-none text-white">
                BD United <span class="text-emerald-400">Arena</span>
              </div>
              <div class="text-[10px] tracking-[0.18em] uppercase text-amber-300/90">Matchday Glass 9D</div>
            </div>
          </a>
          <button class="lg:hidden text-slate-400 hover:text-white" (click)="mobileMenuOpen.set(false)">
            <lucide-icon [img]="XIcon" class="w-5 h-5"></lucide-icon>
          </button>
        </div>

        <nav class="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          @if (auth.isSpectator()) {
            <div class="px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-emerald-400">
              Spectator View
            </div>
          } @else if (auth.isManager()) {
            <div class="px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-sky-400">
              Captain Console
            </div>
          }
          @for (item of visibleNavItems(); track item.route) {
            <a
              [routerLink]="item.route"
              routerLinkActive="bg-emerald-500/15 text-emerald-300 border-emerald-500/40 shadow-sm"
              (click)="mobileMenuOpen.set(false)"
              class="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800/60 border border-transparent transition-all"
            >
              <lucide-icon [img]="item.icon" class="w-4 h-4 shrink-0"></lucide-icon>
              <span class="truncate">{{ item.label }}</span>
            </a>
          }
        </nav>

        <div class="p-3 border-t border-slate-800/80">
          @if (auth.isAuthenticated()) {
            <div class="rounded-xl bg-slate-900/90 border border-slate-800 p-3 flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs font-semibold text-white truncate">{{ auth.currentUser()?.full_name }}</div>
                <div class="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  {{ auth.isAdmin() ? 'Admin Control' : auth.isManager() ? 'Team Captain' : 'Spectator' }}
                </div>
              </div>
              <button
                (click)="auth.logout()"
                title="Sign Out"
                class="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
              >
                <lucide-icon [img]="LogOutIcon" class="w-4 h-4"></lucide-icon>
              </button>
            </div>
          } @else {
            <a
              routerLink="/login"
              class="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase py-2.5 px-3 flex items-center justify-center gap-2 transition-colors"
            >
              <lucide-icon [img]="LogInIcon" class="w-4 h-4"></lucide-icon>
              Admin / Captain Login
            </a>
          }
        </div>
      </aside>

      <!-- Main Workspace -->
      <div class="flex-1 flex flex-col min-w-0">
        <header class="sticky top-0 z-30 h-16 px-3 sm:px-4 lg:px-6 border-b border-emerald-500/20 bg-[#04140d]/70 backdrop-blur-2xl flex items-center justify-between gap-2 sm:gap-4">
          <div class="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              class="lg:hidden p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white"
              (click)="mobileMenuOpen.set(true)"
            >
              <lucide-icon [img]="MenuIcon" class="w-5 h-5"></lucide-icon>
            </button>

            <div class="flex items-center gap-2 bg-slate-900/90 border border-slate-700/70 rounded-xl px-2.5 sm:px-3 py-1.5 min-w-0">
              <lucide-icon [img]="TrophyIcon" class="w-4 h-4 text-amber-400 shrink-0"></lucide-icon>
              <select
                class="bg-transparent text-xs sm:text-sm font-medium text-white focus:outline-none max-w-[155px] sm:max-w-[280px] truncate"
                [value]="ctx.activeTournamentId()"
                (change)="onTournamentChange($event)"
              >
                @for (t of ctx.tournaments(); track t.id) {
                  <option [value]="t.id" class="bg-slate-900 text-white">{{ t.name }} ({{ t.status }})</option>
                } @empty {
                  <option value="" class="bg-slate-900 text-slate-400">No Tournament Created Yet</option>
                }
              </select>
            </div>
          </div>

          <div class="flex items-center gap-2 sm:gap-3 shrink-0">
            @if (auth.isAdmin() && dbStatus()) {
              <a
                routerLink="/settings"
                [title]="dbStatus().is_persistent_postgres ? 'Connected to PostgreSQL: ' + dbStatus().database_host : 'Using temporary SQLite — click to configure Neon'"
                class="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold"
                [ngClass]="dbStatus().is_persistent_postgres ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300' : 'bg-rose-500/15 border-rose-500/40 text-rose-300'"
              >
                <lucide-icon [img]="DatabaseIcon" class="w-3.5 h-3.5"></lucide-icon>
                <span>{{ dbStatus().is_persistent_postgres ? 'Neon / PG' : 'Temp SQLite' }}</span>
              </a>
            }

            <!-- Auto-Refresh Live Sync Pill -->
            <button
              (click)="liveSync.toggleAutoRefresh()"
              title="Toggle Automatic Live Refresh"
              class="px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 transition-colors"
              [ngClass]="liveSync.autoRefresh() ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-400'"
            >
              <lucide-icon [img]="RefreshIcon" class="w-3.5 h-3.5" [class.animate-spin]="liveSync.wsLive() && liveSync.autoRefresh()"></lucide-icon>
              <span class="hidden md:inline">{{ liveSync.autoRefresh() ? 'Auto-Refresh ON' : 'Auto-Refresh OFF' }}</span>
            </button>

            @if (auth.isAdmin()) {
              <div class="relative">
                <button
                  (click)="notifOpen.set(!notifOpen())"
                  class="relative p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-slate-300 hover:text-white transition-colors"
                >
                  <lucide-icon [img]="BellIcon" class="w-4 h-4"></lucide-icon>
                  @if (ctx.unreadCount() > 0) {
                    <span class="absolute -top-1 -right-1 px-1.5 min-w-[18px] h-[18px] rounded-full bg-emerald-500 text-slate-950 text-[10px] font-bold flex items-center justify-center">
                      {{ ctx.unreadCount() }}
                    </span>
                  }
                </button>
                @if (notifOpen()) {
                  <div class="absolute right-0 mt-2 w-80 rounded-2xl arena-glass shadow-2xl p-3 z-50">
                    <div class="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                      <span class="text-xs font-bold uppercase tracking-wider text-slate-300">Live Alerts</span>
                      <button (click)="markAllRead()" class="text-xs text-emerald-400 hover:underline">Mark all read</button>
                    </div>
                    <div class="max-h-64 overflow-y-auto space-y-2">
                      @for (n of ctx.notifications().slice(0, 6); track n.id) {
                        <div class="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800/80 text-xs">
                          <div class="font-semibold text-white">{{ n.title }}</div>
                          <div class="text-slate-400 mt-0.5">{{ n.message }}</div>
                        </div>
                      } @empty {
                        <div class="py-4 text-center text-xs text-slate-500">No notifications yet.</div>
                      }
                    </div>
                  </div>
                }
              </div>
            }

            @if (auth.isAuthenticated()) {
              <div class="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800">
                <div class="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 font-bold text-xs flex items-center justify-center">
                  {{ userInitials() }}
                </div>
                <div class="hidden sm:block text-left">
                  <div class="text-xs font-semibold text-white leading-tight">{{ auth.currentUser()?.username }}</div>
                  <div class="text-[10px] text-emerald-400 leading-tight">
                    {{ auth.isAdmin() ? 'Admin' : auth.isManager() ? 'Captain' : 'Spectator' }}
                  </div>
                </div>
              </div>
            } @else {
              <div class="flex items-center gap-2">
                <span class="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-emerald-300">
                  <lucide-icon [img]="EyeIcon" class="w-3.5 h-3.5"></lucide-icon>
                  Spectator
                </span>
                <a
                  routerLink="/login"
                  class="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase"
                >
                  Login
                </a>
              </div>
            }
          </div>
        </header>

        <main class="flex-1 p-3 sm:p-4 lg:p-6 pb-22 md:pb-6 max-w-[1600px] w-full mx-auto">
          @if (auth.isAdmin() && dbStatus() && !dbStatus().is_persistent_postgres) {
            <div class="mb-4 px-4 py-3 rounded-2xl bg-amber-500/15 border border-amber-400/50 text-xs text-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <b class="text-amber-300 uppercase tracking-wider">Temporary SQLite Mode Active:</b>
                Backend is not connected to Neon / PostgreSQL ({{ dbStatus().database_host }}), so data will not appear in Neon and resets on Render restarts.
              </div>
              <a routerLink="/settings" class="shrink-0 px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-[11px] uppercase text-center">
                Connect Neon DB
              </a>
            </div>
          }
          <router-outlet></router-outlet>
        </main>

        <!-- Mobile Quick Bottom Navigation Bar (Multi-User Phone Friendly) -->
        <nav class="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#05130d]/95 backdrop-blur-xl border-t border-emerald-500/25 grid grid-cols-4 px-1">
          <a routerLink="/auction-ground" routerLinkActive="text-amber-400" class="flex flex-col items-center justify-center gap-1 text-[10px] font-semibold text-slate-400">
            <lucide-icon [img]="MonitorPlayIcon" class="w-4 h-4"></lucide-icon>
            <span>Auction</span>
          </a>
          <a routerLink="/card-studio" routerLinkActive="text-emerald-400" class="flex flex-col items-center justify-center gap-1 text-[10px] font-semibold text-slate-400">
            <lucide-icon [img]="IdCardIcon" class="w-4 h-4"></lucide-icon>
            <span>Cards</span>
          </a>
          <a routerLink="/teams" routerLinkActive="text-emerald-400" class="flex flex-col items-center justify-center gap-1 text-[10px] font-semibold text-slate-400">
            <lucide-icon [img]="ShieldIcon" class="w-4 h-4"></lucide-icon>
            <span>Teams</span>
          </a>
          <a routerLink="/points-table" routerLinkActive="text-emerald-400" class="flex flex-col items-center justify-center gap-1 text-[10px] font-semibold text-slate-400">
            <lucide-icon [img]="AwardIcon" class="w-4 h-4"></lucide-icon>
            <span>Table</span>
          </a>
        </nav>
      </div>
    </div>
  `,
})
export class ShellComponent implements OnInit {
  auth = inject(AuthService);
  ctx = inject(TournamentContextService);
  liveSync = inject(LiveSyncService);
  private api = inject(ApiService);

  mobileMenuOpen = signal(false);
  notifOpen = signal(false);
  dbStatus = signal<any>(null);

  TrophyIcon = Trophy;
  DatabaseIcon = Database;
  BellIcon = Bell;
  MenuIcon = Menu;
  XIcon = X;
  LogOutIcon = LogOut;
  LogInIcon = LogIn;
  EyeIcon = Eye;
  MonitorPlayIcon = MonitorPlay;
  IdCardIcon = IdCard;
  ShieldIcon = Shield;
  AwardIcon = Award;
  RefreshIcon = RefreshCw;

  private readonly navItems: NavItem[] = [
    { label: 'Live Auction', route: '/auction-ground', icon: MonitorPlay, spectatorAllowed: true, captainAllowed: true },
    { label: 'My Team', route: '/squad-management', icon: Sparkles, captainAllowed: true },
    { label: 'All Cards', route: '/card-studio', icon: IdCard, spectatorAllowed: true, captainAllowed: true },
    { label: 'Teams', route: '/teams', icon: Shield, spectatorAllowed: true, captainAllowed: true },
    { label: 'Point Table', route: '/points-table', icon: Award, spectatorAllowed: true, captainAllowed: true },
    { label: 'Dashboard', route: '/dashboard', icon: LayoutDashboard, adminOnly: true },
    { label: 'Tournaments', route: '/tournaments', icon: Trophy, adminOnly: true },
    { label: 'Players', route: '/players', icon: Users, adminOnly: true },
    { label: 'Auction Console', route: '/live-auction', icon: Gavel, adminOnly: true },
    { label: 'Auction History', route: '/auction-history', icon: History, adminOnly: true },
    { label: 'Fixtures', route: '/fixtures', icon: Calendar, adminOnly: true },
    { label: 'Live Matches', route: '/live-matches', icon: Activity, adminOnly: true },
    { label: 'Statistics', route: '/statistics', icon: BarChart3, adminOnly: true },
    { label: 'Brackets', route: '/brackets', icon: GitBranch, adminOnly: true },
    { label: 'Notifications', route: '/notifications', icon: Bell, adminOnly: true },
    { label: 'Reports', route: '/reports', icon: FileSpreadsheet, adminOnly: true },
    { label: 'User Management', route: '/users', icon: UserCog, adminOnly: true },
    { label: 'Settings', route: '/settings', icon: Settings, adminOnly: true },
  ];

  visibleNavItems = computed(() => {
    if (this.auth.isAdmin()) return this.navItems;
    if (this.auth.isManager()) return this.navItems.filter((i) => i.captainAllowed || i.spectatorAllowed);
    return this.navItems.filter((i) => i.spectatorAllowed);
  });

  userInitials = computed(() => {
    const name = this.auth.currentUser()?.full_name || 'FA';
    return name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((x) => x[0].toUpperCase())
      .join('');
  });

  ngOnInit(): void {
    this.ctx.loadTournaments();
    this.auth.refreshMe();
    this.api.get('/system/status').subscribe({
      next: (s) => this.dbStatus.set(s),
    });
  }

  onTournamentChange(event: Event): void {
    const val = (event.target as HTMLSelectElement).value;
    if (val) {
      this.ctx.setActiveTournament(val);
    }
  }

  markAllRead(): void {
    this.api.post('/notifications/read-all', {}).subscribe({
      next: () => this.ctx.loadNotifications(),
    });
  }
}
