import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Eye, Lock, LucideAngularModule, UserPlus } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, LucideAngularModule],
  template: `
    <div class="min-h-screen flex flex-col items-center justify-center p-3 sm:p-6 bg-[#020806] relative overflow-hidden">
      <!-- SANTIAGO BERNABÉU STADIUM PANORAMIC BACKDROP -->
      <svg
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
        class="pointer-events-none fixed inset-0 w-full h-full opacity-90"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="bernabSky" cx="50%" cy="22%" r="70%">
            <stop offset="0%" stop-color="#0d3b28" stop-opacity="0.7" />
            <stop offset="45%" stop-color="#051811" stop-opacity="0.9" />
            <stop offset="100%" stop-color="#020705" stop-opacity="1" />
          </radialGradient>
          <linearGradient id="bernabSteel" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#1e293b" />
            <stop offset="25%" stop-color="#94a3b8" />
            <stop offset="50%" stop-color="#f8fafc" />
            <stop offset="75%" stop-color="#cbd5e1" />
            <stop offset="100%" stop-color="#1e293b" />
          </linearGradient>
          <linearGradient id="bernabGold" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#78350f" />
            <stop offset="50%" stop-color="#facc15" />
            <stop offset="100%" stop-color="#78350f" />
          </linearGradient>
          <linearGradient id="pitchTurf" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#15803d" stop-opacity="0.85" />
            <stop offset="100%" stop-color="#052e16" stop-opacity="0.95" />
          </linearGradient>
          <radialGradient id="floodGlow" cx="50%" cy="0%" r="70%">
            <stop offset="0%" stop-color="#fef9c3" stop-opacity="0.45" />
            <stop offset="60%" stop-color="#4ade80" stop-opacity="0.08" />
            <stop offset="100%" stop-color="#000000" stop-opacity="0" />
          </radialGradient>
        </defs>

        <rect width="1600" height="900" fill="url(#bernabSky)" />
        <polygon points="240,120 740,860 20,860" fill="url(#floodGlow)" />
        <polygon points="1360,120 1580,860 860,860" fill="url(#floodGlow)" />
        <polygon points="800,80 1240,860 360,860" fill="url(#floodGlow)" opacity="0.6" />

        <!-- Bernabéu Sweeping Metallic Roof Louvers & Halo -->
        <ellipse cx="800" cy="240" rx="760" ry="190" fill="none" stroke="url(#bernabSteel)" stroke-width="18" opacity="0.45" />
        <ellipse cx="800" cy="252" rx="720" ry="170" fill="none" stroke="url(#bernabGold)" stroke-width="4" opacity="0.7" />
        <ellipse cx="800" cy="272" rx="680" ry="152" fill="#06140f" fill-opacity="0.75" stroke="#4ade80" stroke-opacity="0.25" stroke-width="2" />

        <!-- Tiered Bernabéu Grandstands -->
        <path d="M 90,320 Q 800,145 1510,320 L 1460,435 Q 800,275 140,435 Z" fill="#0b1f18" stroke="#cbd5e1" stroke-opacity="0.22" stroke-width="2" />
        <path d="M 140,445 Q 800,285 1460,445 L 1410,550 Q 800,400 190,550 Z" fill="#091a14" stroke="#facc15" stroke-opacity="0.28" stroke-width="2" />
        <path d="M 190,560 Q 800,410 1410,560 L 1365,650 Q 800,520 235,650 Z" fill="#071510" stroke="#4ade80" stroke-opacity="0.28" stroke-width="2" />

        <path d="M 225,655 Q 800,525 1375,655" fill="none" stroke="#22c55e" stroke-width="6" opacity="0.6" />
        <path d="M 235,663 Q 800,533 1365,663" fill="none" stroke="#facc15" stroke-width="2.5" opacity="0.85" />

        <!-- Bernabéu Pitch Floor & Chalk Markings -->
        <polygon points="220,668 1380,668 1560,900 40,900" fill="url(#pitchTurf)" />
        <line x1="800" y1="668" x2="800" y2="900" stroke="#ffffff" stroke-opacity="0.45" stroke-width="3" />
        <ellipse cx="800" cy="785" rx="165" ry="52" fill="none" stroke="#ffffff" stroke-opacity="0.5" stroke-width="3" />
        <circle cx="800" cy="785" r="7" fill="#ffffff" fill-opacity="0.85" />
        <polygon points="290,710 1310,710 1460,890 140,890" fill="none" stroke="#ffffff" stroke-opacity="0.32" stroke-width="2.5" />
      </svg>

      <!-- Stadium Banner Header with Official BD United Arena Crest -->
      <div class="relative z-10 text-center mb-5 sm:mb-6 flex flex-col items-center">
        <div class="p-1.5 rounded-2xl arena-glass mb-3 shadow-2xl">
          <img
            src="/bd-united-logo.jpg"
            alt="BD United Arena Logo"
            class="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover border border-amber-400/50"
          />
        </div>
        <div class="inline-flex items-center gap-2 px-4 py-1 rounded-full arena-glass text-amber-300 text-[11px] font-bold uppercase tracking-[0.25em] mb-2 shadow-lg">
          Estadio Santiago Bernabéu • Live Arena Portal
        </div>
        <h1 class="font-display text-3xl sm:text-5xl font-bold uppercase tracking-wider text-white drop-shadow-lg">
          BD United <span class="text-emerald-400">Arena</span> <span class="text-amber-300">9D</span>
        </h1>
      </div>

      <div class="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch relative z-10">
        <!-- Left: ONLY Bernabéu Spectator Stands (No Login Needed) -->
        <div class="lg:col-span-6 rounded-3xl arena-glass p-6 sm:p-7 flex flex-col justify-center shadow-2xl">
          <div class="p-5 rounded-2xl bg-gradient-to-br from-emerald-950/75 to-black/75 border border-emerald-400/35 space-y-4">
            <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
              <lucide-icon [img]="EyeIcon" class="w-4 h-4"></lucide-icon>
              Bernabéu Spectator Stands (No Login Needed)
            </div>
            <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Enter the stadium as a Spectator to watch the Live Auction &amp; Audio Call, All Player Cards, Teams, and the Point Table.
            </p>
            <div class="grid grid-cols-2 gap-2.5 pt-1">
              <a routerLink="/auction-ground" class="py-3 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs uppercase text-center shadow-lg">
                Live Auction
              </a>
              <a routerLink="/card-studio" class="py-3 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-emerald-500/30 text-white font-semibold text-xs uppercase text-center">
                All Cards
              </a>
              <a routerLink="/teams" class="py-3 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-emerald-500/30 text-white font-semibold text-xs uppercase text-center">
                Teams
              </a>
              <a routerLink="/points-table" class="py-3 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-emerald-500/30 text-white font-semibold text-xs uppercase text-center">
                Point Table
              </a>
            </div>
          </div>
        </div>

        <!-- Right: Standard Sign In / Create Account (No One-Click Login Items) -->
        <div class="lg:col-span-6 rounded-3xl arena-glass p-6 sm:p-7 flex flex-col justify-center shadow-2xl">
          <div class="flex items-center gap-4 mb-4 border-b border-emerald-500/20 pb-3">
            <button
              type="button"
              (click)="mode.set('login'); errorMsg.set('')"
              class="text-sm font-bold pb-1 border-b-2 flex items-center gap-1.5 transition-colors"
              [class.text-emerald-400]="mode() === 'login'"
              [class.border-emerald-400]="mode() === 'login'"
              [class.text-slate-400]="mode() !== 'login'"
              [class.border-transparent]="mode() !== 'login'"
            >
              <lucide-icon [img]="LockIcon" class="w-4 h-4"></lucide-icon>
              Sign In
            </button>
            <button
              type="button"
              (click)="mode.set('register'); errorMsg.set('')"
              class="text-sm font-bold pb-1 border-b-2 flex items-center gap-1.5 transition-colors"
              [class.text-amber-400]="mode() === 'register'"
              [class.border-amber-400]="mode() === 'register'"
              [class.text-slate-400]="mode() !== 'register'"
              [class.border-transparent]="mode() !== 'register'"
            >
              <lucide-icon [img]="UserPlusIcon" class="w-4 h-4"></lucide-icon>
              Create Account
            </button>
          </div>

          @if (errorMsg()) {
            <div class="mb-4 px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
              {{ errorMsg() }}
            </div>
          }

          @if (mode() === 'login') {
            <form (ngSubmit)="submitLogin()" class="space-y-4">
              <div>
                <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">User ID or Email</label>
                <input
                  [(ngModel)]="email"
                  name="email"
                  required
                  autocomplete="username"
                  placeholder="Enter your User ID or Email"
                  class="w-full px-4 py-3 rounded-xl bg-black/60 border border-emerald-500/30 text-sm text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
              <div>
                <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">Password</label>
                <input
                  [(ngModel)]="password"
                  name="password"
                  type="password"
                  required
                  autocomplete="current-password"
                  placeholder="••••••••"
                  class="w-full px-4 py-3 rounded-xl bg-black/60 border border-emerald-500/30 text-sm text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
              <button
                type="submit"
                [disabled]="loading()"
                class="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 via-green-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-bold text-sm uppercase tracking-wider shadow-lg shadow-emerald-500/25 disabled:opacity-50 transition-all"
              >
                {{ loading() ? 'Entering Stadium...' : 'Sign In' }}
              </button>
            </form>
          } @else {
            <form (ngSubmit)="submitRegister()" class="space-y-3.5">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs text-slate-300 mb-1">Full Name</label>
                  <input [(ngModel)]="fullName" name="fullName" required placeholder="Your Name" class="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-emerald-500/30 text-sm text-white" />
                </div>
                <div>
                  <label class="block text-xs text-slate-300 mb-1">Username</label>
                  <input [(ngModel)]="username" name="username" required placeholder="username" class="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-emerald-500/30 text-sm text-white" />
                </div>
              </div>
              <div>
                <label class="block text-xs text-slate-300 mb-1">Email</label>
                <input [(ngModel)]="email" name="regEmail" type="email" required placeholder="you@example.com" class="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-emerald-500/30 text-sm text-white" />
              </div>
              <div>
                <label class="block text-xs text-slate-300 mb-1">Password (min 6 chars)</label>
                <input [(ngModel)]="password" name="regPassword" type="password" required minlength="6" placeholder="••••••••" class="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-emerald-500/30 text-sm text-white" />
              </div>
              <button
                type="submit"
                [disabled]="loading()"
                class="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-bold text-sm uppercase tracking-wider disabled:opacity-50"
              >
                {{ loading() ? 'Creating Account...' : 'Register & Enter Stadium' }}
              </button>
            </form>
          }
        </div>
      </div>
    </div>
  `,
})
export class LoginComponent {
  private auth = inject(AuthService);
  private router = inject(Router);

  EyeIcon = Eye;
  LockIcon = Lock;
  UserPlusIcon = UserPlus;

  mode = signal<'login' | 'register'>('login');
  loading = signal(false);
  errorMsg = signal('');

  email = '';
  password = '';
  fullName = '';
  username = '';

  submitLogin(): void {
    if (!this.email.trim() || !this.password) {
      this.errorMsg.set('Please enter your User ID and password.');
      return;
    }
    this.loading.set(true);
    this.errorMsg.set('');
    this.auth.login(this.email.trim(), this.password).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.user.role.name === 'TEAM_MANAGER' && res.user.managed_team_id) {
          this.router.navigate(['/squad-management'], { queryParams: { team: res.user.managed_team_id } });
        } else {
          this.router.navigate(['/auction-ground']);
        }
      },
      error: (err) => {
        this.loading.set(false);
        if (err?.status === 0 || err?.status === 404 || err?.status === 502) {
          this.errorMsg.set('Cannot reach backend API on port 8000. Start FastAPI uvicorn and try again.');
        } else {
          this.errorMsg.set(err?.error?.detail || 'Invalid ID or password.');
        }
      },
    });
  }

  submitRegister(): void {
    this.loading.set(true);
    this.errorMsg.set('');
    this.auth.register({
      email: this.email.trim(),
      username: this.username.trim(),
      full_name: this.fullName.trim(),
      password: this.password,
    }).subscribe({
      next: () => {
        this.loading.set(false);
        this.router.navigate(['/auction-ground']);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(err?.error?.detail || 'Registration failed.');
      },
    });
  }
}
