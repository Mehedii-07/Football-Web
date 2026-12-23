import { Injectable, OnDestroy, signal } from '@angular/core';
import { API_BASE, wsUrl } from './api.service';

export interface VoicePeer {
  peer_id: string;
  name: string;
  role: string;
  muted: boolean;
  speaking: boolean;
  connectionState?: string;
}

@Injectable({ providedIn: 'root' })
export class VoiceCallService implements OnDestroy {
  readonly connected = signal(false);
  readonly connecting = signal(false);
  readonly micMuted = signal(false);
  readonly listenOnly = signal(false);
  readonly deafened = signal(false);
  readonly audioBlocked = signal(false);
  readonly speakerVolume = signal(1.0);
  readonly selfSpeaking = signal(false);
  readonly peers = signal<VoicePeer[]>([]);
  readonly error = signal('');

  private peerId = `p_${Math.random().toString(36).slice(2, 10)}`;
  private roomId = '';
  private ws?: WebSocket;
  private localStream?: MediaStream;
  private pcs = new Map<string, RTCPeerConnection>();
  private pendingCandidates = new Map<string, RTCIceCandidateInit[]>();
  private audioEls = new Map<string, HTMLAudioElement>();
  private audioCtx?: AudioContext;
  private analyserTimer?: any;
  private pingTimer?: any;

  private rtcConfig: RTCConfiguration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      { urls: 'stun:global.stun.twilio.com:3478' },
    ],
    iceCandidatePoolSize: 6,
  };

  ngOnDestroy(): void {
    this.leave();
  }

  private async loadIceServers(): Promise<void> {
    try {
      const res = await fetch(`${API_BASE}/voice/ice-config`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
          this.rtcConfig = { ...this.rtcConfig, iceServers: data.iceServers };
        }
      }
    } catch {
      // keep default STUN servers
    }
  }

  async join(roomId: string, displayName: string, roleLabel: string): Promise<void> {
    if (this.connected() || this.connecting()) return;
    this.error.set('');
    this.listenOnly.set(false);
    this.audioBlocked.set(false);
    this.connecting.set(true);
    this.roomId = roomId;

    await this.loadIceServers();

    if (navigator.mediaDevices?.getUserMedia) {
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
      } catch (err: any) {
        // Fallback to Listen-Only if mic permission is denied or unavailable
        this.listenOnly.set(true);
        this.micMuted.set(true);
        this.error.set(
          `Joined in Listen-Only mode (${err?.name || 'Mic unavailable'}). Allow microphone access to speak.`
        );
      }
    } else {
      this.listenOnly.set(true);
      this.micMuted.set(true);
      this.error.set('Joined in Listen-Only mode (microphone requires HTTPS or localhost).');
    }

    if (this.localStream) {
      this.startMicLevelMonitor();
    }

    const q = new URLSearchParams({
      peer_id: this.peerId,
      name: displayName || 'Spectator',
      role: roleLabel || 'SPECTATOR',
    });
    this.ws = new WebSocket(wsUrl(`/ws/voice/${roomId}?${q.toString()}`));

    this.ws.onopen = () => {
      this.connecting.set(false);
      this.connected.set(true);
      if (this.listenOnly()) {
        this.sendSignal({ type: 'MUTE_STATE', muted: true });
      }
      this.pingTimer = setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'PING' }));
        }
      }, 15000);
    };

    this.ws.onclose = () => {
      if (this.connecting()) {
        this.error.set('Could not connect to Live Audio server. Make sure backend uvicorn is running/updated.');
      }
      this.cleanupConnections();
    };

    this.ws.onerror = () => {
      this.error.set('Voice signaling WebSocket error. Check backend connection.');
      this.cleanupConnections();
    };

    this.ws.onmessage = async (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        await this.handleSignaling(msg);
      } catch (err: any) {
        this.error.set(`Voice handshake error: ${err?.message || 'Signaling failure'}`);
      }
    };
  }

  leave(): void {
    this.ws?.close();
    this.cleanupConnections();
  }

  toggleMute(): void {
    if (this.listenOnly() || !this.localStream) return;
    const next = !this.micMuted();
    this.micMuted.set(next);
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !next;
    }
    if (next) this.selfSpeaking.set(false);
    this.sendSignal({ type: 'MUTE_STATE', muted: next });
  }

  toggleDeafen(): void {
    const next = !this.deafened();
    this.deafened.set(next);
    for (const audio of this.audioEls.values()) {
      audio.muted = next;
    }
  }

  setSpeakerVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, vol));
    this.speakerVolume.set(clamped);
    for (const audio of this.audioEls.values()) {
      audio.volume = clamped;
      if (clamped > 0 && !this.deafened()) {
        audio.play().catch(() => {});
      }
    }
  }

  unlockAudio(): void {
    this.audioBlocked.set(false);
    for (const audio of this.audioEls.values()) {
      audio.muted = this.deafened();
      audio.volume = this.speakerVolume();
      audio.play().catch(() => this.audioBlocked.set(true));
    }
  }

  private async handleSignaling(msg: any): Promise<void> {
    if (msg.type === 'VOICE_PEERS') {
      // Newcomer ALWAYS initiates offers to all existing peers in the room
      const list: VoicePeer[] = msg.peers || [];
      this.peers.set(list);
      for (const peer of list) {
        await this.createOfferFor(peer.peer_id);
      }
    } else if (msg.type === 'VOICE_PEER_JOINED' && msg.peer) {
      // Existing peers add the newcomer and wait for newcomer's OFFER
      const p: VoicePeer = msg.peer;
      this.peers.update((arr) => (arr.some((x) => x.peer_id === p.peer_id) ? arr : [...arr, p]));
    } else if (msg.type === 'VOICE_PEER_LEFT') {
      const pid = msg.peer_id;
      this.peers.update((arr) => arr.filter((x) => x.peer_id !== pid));
      this.closePeer(pid);
    } else if (msg.type === 'MUTE_STATE') {
      this.peers.update((arr) =>
        arr.map((x) => (x.peer_id === msg.peer_id ? { ...x, muted: !!msg.muted } : x))
      );
    } else if (msg.type === 'SPEAKING_STATE') {
      this.peers.update((arr) =>
        arr.map((x) => (x.peer_id === msg.peer_id ? { ...x, speaking: !!msg.speaking } : x))
      );
    } else if (msg.type === 'OFFER' && msg.from) {
      const pc = this.ensurePeerConnection(msg.from);
      if (pc.signalingState !== 'stable') {
        await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
      }
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      await this.flushPendingCandidates(msg.from, pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.sendSignal({ type: 'ANSWER', to: msg.from, sdp: pc.localDescription });
    } else if (msg.type === 'ANSWER' && msg.from) {
      const pc = this.pcs.get(msg.from);
      if (pc && pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        await this.flushPendingCandidates(msg.from, pc);
      }
    } else if (msg.type === 'ICE_CANDIDATE' && msg.from && msg.candidate) {
      const pc = this.pcs.get(msg.from);
      if (pc && pc.remoteDescription) {
        await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
      } else {
        // Queue early ICE candidates until remoteDescription is set!
        const q = this.pendingCandidates.get(msg.from) || [];
        q.push(msg.candidate);
        this.pendingCandidates.set(msg.from, q);
      }
    }
  }

  private async flushPendingCandidates(remotePeerId: string, pc: RTCPeerConnection): Promise<void> {
    const q = this.pendingCandidates.get(remotePeerId);
    if (!q || q.length === 0) return;
    this.pendingCandidates.delete(remotePeerId);
    for (const cand of q) {
      await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
    }
  }

  private ensurePeerConnection(remotePeerId: string): RTCPeerConnection {
    const existing = this.pcs.get(remotePeerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(this.rtcConfig);
    this.pcs.set(remotePeerId, pc);

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    } else {
      // Listen-only participant still needs a recvonly transceiver to receive remote audio
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.sendSignal({ type: 'ICE_CANDIDATE', to: remotePeerId, candidate: e.candidate });
      }
    };

    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      this.peers.update((arr) =>
        arr.map((x) => (x.peer_id === remotePeerId ? { ...x, connectionState: state } : x))
      );
      if ((state === 'failed' || state === 'disconnected') && this.peerId > remotePeerId) {
        setTimeout(() => {
          if (this.pcs.get(remotePeerId)?.iceConnectionState === state) {
            this.createOfferFor(remotePeerId, true).catch(() => {});
          }
        }, 1800);
      }
    };

    pc.ontrack = (e) => {
      const remoteStream = e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track]);
      let audio = this.audioEls.get(remotePeerId);
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        audio.setAttribute('playsinline', 'true');
        audio.muted = this.deafened();
        audio.volume = this.speakerVolume();
        document.body.appendChild(audio);
        this.audioEls.set(remotePeerId, audio);
      }
      audio.srcObject = remoteStream;
      audio.play().catch(() => {
        this.audioBlocked.set(true);
      });
    };

    return pc;
  }

  private async createOfferFor(remotePeerId: string, iceRestart = false): Promise<void> {
    const pc = this.ensurePeerConnection(remotePeerId);
    const offer = await pc.createOffer({ iceRestart });
    await pc.setLocalDescription(offer);
    this.sendSignal({ type: 'OFFER', to: remotePeerId, sdp: pc.localDescription });
  }

  private closePeer(remotePeerId: string): void {
    this.pendingCandidates.delete(remotePeerId);
    const pc = this.pcs.get(remotePeerId);
    if (pc) {
      pc.close();
      this.pcs.delete(remotePeerId);
    }
    const audio = this.audioEls.get(remotePeerId);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      this.audioEls.delete(remotePeerId);
    }
  }

  private startMicLevelMonitor(): void {
    if (!this.localStream) return;
    try {
      this.audioCtx = new AudioContext();
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      const source = this.audioCtx.createMediaStreamSource(this.localStream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);

      let lastSpeaking = false;
      this.analyserTimer = setInterval(() => {
        if (this.micMuted()) {
          if (lastSpeaking) {
            lastSpeaking = false;
            this.selfSpeaking.set(false);
            this.sendSignal({ type: 'SPEAKING_STATE', speaking: false });
          }
          return;
        }
        analyser.getByteFrequencyData(buf);
        const avg = buf.reduce((s, v) => s + v, 0) / buf.length;
        const speakingNow = avg > 14;
        if (speakingNow !== lastSpeaking) {
          lastSpeaking = speakingNow;
          this.selfSpeaking.set(speakingNow);
          this.sendSignal({ type: 'SPEAKING_STATE', speaking: speakingNow });
        }
      }, 220);
    } catch {
      // ignore analyser failure
    }
  }

  private sendSignal(payload: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private cleanupConnections(): void {
    this.connected.set(false);
    this.connecting.set(false);
    this.selfSpeaking.set(false);
    this.micMuted.set(false);
    this.listenOnly.set(false);
    this.audioBlocked.set(false);
    this.peers.set([]);
    this.pendingCandidates.clear();
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.analyserTimer) clearInterval(this.analyserTimer);
    this.audioCtx?.close().catch(() => {});
    this.audioCtx = undefined;

    for (const pid of Array.from(this.pcs.keys())) {
      this.closePeer(pid);
    }
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) t.stop();
      this.localStream = undefined;
    }
  }
}
