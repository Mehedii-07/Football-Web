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
  readonly deafened = signal(false);
  readonly speakerVolume = signal(1.0);
  readonly selfSpeaking = signal(false);
  readonly peers = signal<VoicePeer[]>([]);
  readonly error = signal('');

  private peerId = `p_${Math.random().toString(36).slice(2, 10)}`;
  private roomId = '';
  private ws?: WebSocket;
  private localStream?: MediaStream;
  private pcs = new Map<string, RTCPeerConnection>();
  private audioEls = new Map<string, HTMLAudioElement>();
  private audioCtx?: AudioContext;
  private analyserTimer?: any;
  private pingTimer?: any;

  private rtcConfig: RTCConfiguration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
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
    this.connecting.set(true);
    this.roomId = roomId;

    if (!navigator.mediaDevices?.getUserMedia) {
      this.connecting.set(false);
      this.error.set('Live Audio requires microphone permissions over HTTPS or localhost.');
      return;
    }

    await this.loadIceServers();

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate: 48000,
          channelCount: 1,
        },
        video: false,
      });
    } catch (err: any) {
      this.connecting.set(false);
      this.error.set(err?.message || 'Microphone access denied. Allow mic permission in browser to join live audio.');
      return;
    }

    this.startMicLevelMonitor();

    const q = new URLSearchParams({
      peer_id: this.peerId,
      name: displayName || 'Spectator',
      role: roleLabel || 'SPECTATOR',
    });
    this.ws = new WebSocket(wsUrl(`/ws/voice/${roomId}?${q.toString()}`));

    this.ws.onopen = () => {
      this.connecting.set(false);
      this.connected.set(true);
      this.pingTimer = setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'PING' }));
        }
      }, 15000);
    };

    this.ws.onclose = () => {
      this.cleanupConnections();
    };

    this.ws.onerror = () => {
      this.error.set('Voice signaling connection interrupted.');
      this.cleanupConnections();
    };

    this.ws.onmessage = async (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        await this.handleSignaling(msg);
      } catch {
        // ignore malformed packets
      }
    };
  }

  leave(): void {
    this.ws?.close();
    this.cleanupConnections();
  }

  toggleMute(): void {
    const next = !this.micMuted();
    this.micMuted.set(next);
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !next;
      }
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

  private enhanceOpusSdp(sdp?: string): string | undefined {
    if (!sdp) return sdp;
    return sdp.replace(
      /a=fmtp:111 (.+)/g,
      'a=fmtp:111 $1;useinbandfec=1;usedtx=0;stereo=0;maxaveragebitrate=40000;minptime=10'
    );
  }

  private async handleSignaling(msg: any): Promise<void> {
    if (msg.type === 'VOICE_PEERS') {
      const list: VoicePeer[] = msg.peers || [];
      this.peers.set(list);
      for (const peer of list) {
        if (this.peerId > peer.peer_id) {
          await this.createOfferFor(peer.peer_id);
        }
      }
    } else if (msg.type === 'VOICE_PEER_JOINED' && msg.peer) {
      const p: VoicePeer = msg.peer;
      this.peers.update((arr) => (arr.some((x) => x.peer_id === p.peer_id) ? arr : [...arr, p]));
      if (this.peerId > p.peer_id) {
        await this.createOfferFor(p.peer_id);
      }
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
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      const answer = await pc.createAnswer();
      answer.sdp = this.enhanceOpusSdp(answer.sdp);
      await pc.setLocalDescription(answer);
      this.sendSignal({ type: 'ANSWER', to: msg.from, sdp: answer });
    } else if (msg.type === 'ANSWER' && msg.from) {
      const pc = this.pcs.get(msg.from);
      if (pc && pc.signalingState !== 'stable') {
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      }
    } else if (msg.type === 'ICE_CANDIDATE' && msg.from && msg.candidate) {
      const pc = this.pcs.get(msg.from);
      if (pc) {
        await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
      }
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
      audio.srcObject = e.streams[0];
      audio.play().catch(() => {});
    };

    return pc;
  }

  private async createOfferFor(remotePeerId: string, iceRestart = false): Promise<void> {
    const pc = this.ensurePeerConnection(remotePeerId);
    const offer = await pc.createOffer({ iceRestart });
    offer.sdp = this.enhanceOpusSdp(offer.sdp);
    await pc.setLocalDescription(offer);
    this.sendSignal({ type: 'OFFER', to: remotePeerId, sdp: offer });
  }

  private closePeer(remotePeerId: string): void {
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
        const speakingNow = avg > 16;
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
    this.peers.set([]);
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
