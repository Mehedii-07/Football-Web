import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs';
import { ApiService } from './api.service';

export type RoleName = 'SUPER_ADMIN' | 'TOURNAMENT_ADMIN' | 'TEAM_MANAGER' | 'PUBLIC_VIEWER';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  full_name: string;
  avatar_url?: string;
  is_active: boolean;
  assigned_tournament_id?: string | null;
  managed_team_id?: string | null;
  managed_team_name?: string | null;
  role: {
    id: string;
    name: RoleName;
    display_name: string;
  };
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  user: AuthUser;
}

const ACCESS_KEY = 'fa_access_token';
const REFRESH_KEY = 'fa_refresh_token';
const USER_KEY = 'fa_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private api = inject(ApiService);
  private router = inject(Router);

  private _user = signal<AuthUser | null>(this.loadStoredUser());
  readonly currentUser = this._user.asReadonly();
  readonly isAuthenticated = computed(() => this._user() !== null && !!this.getAccessToken());
  readonly userRole = computed<RoleName>(() => this._user()?.role?.name ?? 'PUBLIC_VIEWER');
  readonly isAdmin = computed(() => this.isAuthenticated() && ['SUPER_ADMIN', 'TOURNAMENT_ADMIN'].includes(this.userRole()));
  readonly isSuperAdmin = computed(() => this.isAuthenticated() && this.userRole() === 'SUPER_ADMIN');
  readonly isManager = computed(() => this.isAuthenticated() && this.userRole() === 'TEAM_MANAGER');
  readonly isSpectator = computed(() => !this.isAuthenticated() || this.userRole() === 'PUBLIC_VIEWER');

  private loadStoredUser(): AuthUser | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  getAccessToken(): string | null {
    return localStorage.getItem(ACCESS_KEY);
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(REFRESH_KEY);
  }

  hasRole(...roles: RoleName[]): boolean {
    return roles.includes(this.userRole());
  }

  login(email: string, password: string) {
    return this.api.post<TokenResponse>('/auth/login', { email, password }).pipe(
      tap((res) => this.persistSession(res))
    );
  }

  register(payload: { email: string; username: string; full_name: string; password: string }) {
    return this.api.post<TokenResponse>('/auth/register', payload).pipe(
      tap((res) => this.persistSession(res))
    );
  }

  refreshSession() {
    const rt = this.getRefreshToken();
    return this.api.post<TokenResponse>('/auth/refresh', { refresh_token: rt }).pipe(
      tap((res) => this.persistSession(res))
    );
  }

  refreshMe() {
    if (!this.getAccessToken()) return;
    this.api.get<AuthUser>('/auth/me').subscribe({
      next: (u) => {
        this._user.set(u);
        localStorage.setItem(USER_KEY, JSON.stringify(u));
      },
      error: () => this.logout(false),
    });
  }

  private persistSession(res: TokenResponse): void {
    localStorage.setItem(ACCESS_KEY, res.access_token);
    localStorage.setItem(REFRESH_KEY, res.refresh_token);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    this._user.set(res.user);
  }

  logout(redirect = true): void {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(USER_KEY);
    this._user.set(null);
    if (redirect) {
      this.router.navigate(['/login']);
    }
  }
}
