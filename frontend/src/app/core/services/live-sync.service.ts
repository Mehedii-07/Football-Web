import { Injectable, OnDestroy, signal } from '@angular/core';
import { wsUrl } from './api.service';

@Injectable({ providedIn: 'root' })
export class LiveSyncService implements OnDestroy {
  readonly autoRefresh = signal<boolean>(localStorage.getItem('fa_auto_refresh') !== 'false');
  readonly wsLive = signal(false);
  readonly lastSyncAt = signal<Date>(new Date());

  // Reactive ticks that any component can observe in effect() to auto-refresh cleanly
  readonly syncTick = signal(0);
  readonly tournamentsTick = signal(0);
  readonly playersTick = signal(0);
  readonly teamsTick = signal(0);
  readonly auctionsTick = signal(0);
  readonly matchesTick = signal(0);

  private ws?: WebSocket;
  private pollTimer?: any;
  private pingTimer?: any;
  private reconnectTimer?: any;
  private destroyed = false;

  private visibilityHandler = () => {
    if (document.visibilityState === 'visible' && this.autoRefresh()) {
      this.triggerAll();
    }
  };

  constructor() {
    this.connectWs();
    this.startBackgroundTimer();
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.ws?.close();
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    document.removeEventListener('visibilitychange', this.visibilityHandler);
  }

  toggleAutoRefresh(): void {
    const next = !this.autoRefresh();
    this.autoRefresh.set(next);
    localStorage.setItem('fa_auto_refresh', String(next));
    if (next) {
      this.triggerAll();
    }
  }

  triggerAll(): void {
    this.lastSyncAt.set(new Date());
    this.syncTick.update((v) => v + 1);
    this.tournamentsTick.update((v) => v + 1);
    this.playersTick.update((v) => v + 1);
    this.teamsTick.update((v) => v + 1);
    this.auctionsTick.update((v) => v + 1);
    this.matchesTick.update((v) => v + 1);
  }

  private bumpScope(scope?: string): void {
    this.lastSyncAt.set(new Date());
    this.syncTick.update((v) => v + 1);
    switch (scope) {
      case 'tournaments':
        this.tournamentsTick.update((v) => v + 1);
        break;
      case 'players':
        this.playersTick.update((v) => v + 1);
        break;
      case 'teams':
        this.teamsTick.update((v) => v + 1);
        break;
      case 'auctions':
        this.auctionsTick.update((v) => v + 1);
        this.playersTick.update((v) => v + 1);
        this.teamsTick.update((v) => v + 1);
        break;
      case 'matches':
        this.matchesTick.update((v) => v + 1);
        break;
      default:
        this.triggerAll();
    }
  }

  private startBackgroundTimer(): void {
    // Gentle 8-second auto-refresh when tab is visible & auto-refresh is enabled
    this.pollTimer = setInterval(() => {
      if (this.autoRefresh() && document.visibilityState === 'visible') {
        this.triggerAll();
      }
    }, 8000);
  }

  private connectWs(): void {
    if (this.destroyed) return;
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);

    try {
      this.ws = new WebSocket(wsUrl('/ws/notifications'));
      this.ws.onopen = () => {
        this.wsLive.set(true);
        this.pingTimer = setInterval(() => {
          if (this.ws?.readyState === WebSocket.OPEN) {
            this.ws.send('ping');
          }
        }, 20000);
      };
      this.ws.onclose = () => {
        this.wsLive.set(false);
        if (this.pingTimer) clearInterval(this.pingTimer);
        if (!this.destroyed) {
          this.reconnectTimer = setTimeout(() => this.connectWs(), 3000);
        }
      };
      this.ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.event === 'DATA_SYNC') {
            this.bumpScope(msg.scope);
          } else if (msg.event && msg.event !== 'PONG') {
            this.bumpScope();
          }
        } catch {
          // ignore non-JSON
        }
      };
    } catch {
      this.wsLive.set(false);
    }
  }
}
