import { Routes } from '@angular/router';
import { roleGuard } from './core/guards/auth.guard';
import { ShellComponent } from './layout/shell/shell.component';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: '',
    component: ShellComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'auction-ground' },
      // Spectator-accessible read-only views: Live Auction, All Cards, Teams, Point Table
      { path: 'auction-ground', loadComponent: () => import('./features/auction-ground/auction-ground.component').then((m) => m.AuctionGroundComponent) },
      { path: 'card-studio', loadComponent: () => import('./features/card-studio/card-studio.component').then((m) => m.CardStudioComponent) },
      { path: 'teams', loadComponent: () => import('./features/teams/teams.component').then((m) => m.TeamsComponent) },
      { path: 'points-table', loadComponent: () => import('./features/points-table/points-table.component').then((m) => m.PointsTableComponent) },

      // Captain + Admin Squad View
      {
        path: 'squad-management',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN', 'TEAM_MANAGER')],
        loadComponent: () => import('./features/squad-management/squad-management.component').then((m) => m.SquadManagementComponent),
      },

      // Admin-only routes
      {
        path: 'dashboard',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      {
        path: 'tournaments',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/tournaments/tournaments.component').then((m) => m.TournamentsComponent),
      },
      {
        path: 'players',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/players/players.component').then((m) => m.PlayersComponent),
      },
      {
        path: 'live-auction',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/live-auction/live-auction.component').then((m) => m.LiveAuctionComponent),
      },
      {
        path: 'auction-history',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/auction-history/auction-history.component').then((m) => m.AuctionHistoryComponent),
      },
      {
        path: 'fixtures',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/fixtures/fixtures.component').then((m) => m.FixturesComponent),
      },
      {
        path: 'live-matches',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/live-matches/live-matches.component').then((m) => m.LiveMatchesComponent),
      },
      {
        path: 'statistics',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/statistics/statistics.component').then((m) => m.StatisticsComponent),
      },
      {
        path: 'brackets',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/brackets/brackets.component').then((m) => m.BracketsComponent),
      },
      {
        path: 'notifications',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/notifications/notifications.component').then((m) => m.NotificationsComponent),
      },
      {
        path: 'reports',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/reports/reports.component').then((m) => m.ReportsComponent),
      },
      {
        path: 'users',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/users/users.component').then((m) => m.UsersComponent),
      },
      {
        path: 'settings',
        canActivate: [roleGuard('SUPER_ADMIN', 'TOURNAMENT_ADMIN')],
        loadComponent: () => import('./features/settings/settings.component').then((m) => m.SettingsComponent),
      },
    ],
  },
  { path: '**', redirectTo: 'auction-ground' },
];
