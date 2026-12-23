import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TournamentContextService } from '../../core/services/tournament-context.service';

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl font-bold uppercase tracking-wide text-white">
            User & Captain <span class="text-emerald-400">Management</span>
          </h1>
          <p class="text-sm text-slate-400">Create accounts, assign Team Captains to franchises, and review audit logs.</p>
        </div>
        @if (auth.isSuperAdmin()) {
          <button (click)="modalOpen.set(true)" class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase">
            + Create User / Captain
          </button>
        }
      </div>

      @if (toast()) {
        <div class="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">{{ toast() }}</div>
      }

      <div class="rounded-2xl arena-card-surface overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-900/90 text-[11px] uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th class="px-4 py-3">User</th>
                <th class="px-4 py-3">Email</th>
                <th class="px-4 py-3">Role</th>
                <th class="px-4 py-3">Assigned Team</th>
                <th class="px-4 py-3">Status</th>
                <th class="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800/70">
              @for (u of users(); track u.id) {
                <tr>
                  <td class="px-4 py-3 font-semibold text-white">{{ u.full_name }} <span class="text-xs text-slate-400">&#64;{{ u.username }}</span></td>
                  <td class="px-4 py-3 text-slate-300">{{ u.email }}</td>
                  <td class="px-4 py-3">
                    <span class="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-xs font-bold">{{ u.role.display_name }}</span>
                  </td>
                  <td class="px-4 py-3 text-xs text-amber-300">
                    @if (auth.isSuperAdmin() && u.role.name === 'TEAM_MANAGER') {
                      <select
                        [value]="assignedTeamId(u.id)"
                        (change)="assignTeam(u.id, $event)"
                        class="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                      >
                        <option value="">-- Assign Team --</option>
                        @for (t of teams(); track t.id) {
                          <option [value]="t.id">{{ t.name }}</option>
                        }
                      </select>
                    } @else {
                      {{ assignedTeamName(u.id) || '-' }}
                    }
                  </td>
                  <td class="px-4 py-3 text-xs" [ngClass]="u.is_active ? 'text-emerald-400' : 'text-rose-400'">{{ u.is_active ? 'Active' : 'Disabled' }}</td>
                  <td class="px-4 py-3 text-right">
                    @if (auth.isSuperAdmin() && u.id !== auth.currentUser()?.id) {
                      <button (click)="toggleActive(u)" class="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200">
                        {{ u.is_active ? 'Disable' : 'Enable' }}
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>

      @if (auth.isSuperAdmin()) {
        <div class="rounded-2xl arena-card-surface p-5">
          <h2 class="font-display text-xl font-bold uppercase text-white mb-3">Security Audit Trail</h2>
          <div class="space-y-2 max-h-72 overflow-y-auto text-xs">
            @for (l of auditLogs(); track l.id) {
              <div class="p-2.5 rounded-xl bg-slate-900/75 border border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <span class="px-2 py-0.5 rounded bg-slate-800 text-amber-300 font-mono">{{ l.action }}</span>
                  <span class="ml-2 text-slate-300">{{ l.actor_email || 'System' }} ({{ l.actor_role }}) → {{ l.resource }}</span>
                </div>
                <span class="text-slate-500 font-mono">{{ l.created_at.slice(0, 19) }}</span>
              </div>
            }
          </div>
        </div>
      }

      @if (modalOpen()) {
        <div class="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div class="w-full max-w-md rounded-2xl arena-card-surface p-6">
            <h2 class="font-display text-2xl font-bold uppercase text-white mb-4">Create User / Captain</h2>
            <form (ngSubmit)="createUser()" class="space-y-3 text-sm">
              <input [(ngModel)]="form.full_name" name="fn" placeholder="Full Name" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              <input [(ngModel)]="form.username" name="un" placeholder="Username (Login ID)" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              <input [(ngModel)]="form.email" name="em" type="email" placeholder="Email" required class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              <input [(ngModel)]="form.password" name="pw" type="password" placeholder="Password" required minlength="6" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white" />
              <select [(ngModel)]="form.role_name" name="role" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                <option value="TEAM_MANAGER">Team Captain</option>
                <option value="PUBLIC_VIEWER">Spectator</option>
                <option value="TOURNAMENT_ADMIN">Tournament Admin</option>
                <option value="SUPER_ADMIN">Super Admin</option>
              </select>
              @if (form.role_name === 'TEAM_MANAGER') {
                <select [(ngModel)]="form.team_id" name="team_id" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white">
                  <option value="">-- Assign to Team (Optional) --</option>
                  @for (t of teams(); track t.id) {
                    <option [value]="t.id">{{ t.name }}</option>
                  }
                </select>
              }
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" (click)="modalOpen.set(false)" class="px-4 py-2 rounded-xl bg-slate-800 text-slate-300">Cancel</button>
                <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold">Create</button>
              </div>
            </form>
          </div>
        </div>
      }
    </div>
  `,
})
export class UsersComponent implements OnInit {
  private api = inject(ApiService);
  private ctx = inject(TournamentContextService);
  auth = inject(AuthService);

  users = signal<any[]>([]);
  teams = signal<any[]>([]);
  auditLogs = signal<any[]>([]);
  modalOpen = signal(false);
  toast = signal('');
  form: any = { full_name: '', username: '', email: '', password: '', role_name: 'TEAM_MANAGER', team_id: '' };

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.get<any[]>('/users').subscribe((res) => this.users.set(res));
    this.api.get<any[]>('/teams', { tournament_id: this.ctx.activeTournamentId() || undefined }).subscribe((res) => this.teams.set(res));
    if (this.auth.isSuperAdmin()) {
      this.api.get<any[]>('/audit-logs').subscribe((res) => this.auditLogs.set(res));
    }
  }

  assignedTeamId(userId: string): string {
    return this.teams().find((t) => t.manager_id === userId)?.id || '';
  }

  assignedTeamName(userId: string): string {
    return this.teams().find((t) => t.manager_id === userId)?.name || '';
  }

  assignTeam(userId: string, event: Event): void {
    const teamId = (event.target as HTMLSelectElement).value;
    if (!teamId) return;
    this.api.patch(`/users/${userId}`, { team_id: teamId }).subscribe(() => {
      this.toast.set('Captain assigned to team!');
      this.load();
    });
  }

  createUser(): void {
    const payload = { ...this.form, team_id: this.form.team_id || null };
    this.api.post('/users', payload).subscribe(() => {
      this.modalOpen.set(false);
      this.form = { full_name: '', username: '', email: '', password: '', role_name: 'TEAM_MANAGER', team_id: '' };
      this.toast.set('User created.');
      this.load();
    });
  }

  toggleActive(u: any): void {
    this.api.patch(`/users/${u.id}`, { is_active: !u.is_active }).subscribe(() => this.load());
  }
}
