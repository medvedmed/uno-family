import { ClientToServerMessage, ServerToClientMessage } from './protocol';

interface CompactSignal {
  t: 'o' | 'a';
  u: string; // ice-ufrag
  p: string; // ice-pwd
  f: string; // sha-256 fingerprint
  c: string[]; // compact host candidates: "ip:port" or "host.local:port"
}

function extractCompact(desc: RTCSessionDescriptionInit): CompactSignal {
  const lines = (desc.sdp ?? '').split(/\r?\n/);
  let u = '';
  let p = '';
  let f = '';
  const c: string[] = [];

  for (const line of lines) {
    if (line.startsWith('a=ice-ufrag:')) {
      u = line.slice('a=ice-ufrag:'.length).trim();
    } else if (line.startsWith('a=ice-pwd:')) {
      p = line.slice('a=ice-pwd:'.length).trim();
    } else if (line.startsWith('a=fingerprint:sha-256 ')) {
      f = line.slice('a=fingerprint:sha-256 '.length).trim();
    } else if (line.startsWith('a=candidate:') && line.includes(' typ host')) {
      // Example: a=candidate:316838514 1 udp 2113939711 host.local 59132 typ host ...
      const parts = line.slice('a=candidate:'.length).trim().split(/\s+/);
      if (parts[2]?.toLowerCase() === 'udp' && parts[4] && parts[5]) {
        const entry = `${parts[4]}:${parts[5]}`;
        if (!c.includes(entry) && c.length < 2) {
          c.push(entry);
        }
      }
    }
  }

  return {
    t: desc.type === 'offer' ? 'o' : 'a',
    u,
    p,
    f,
    c,
  };
}

function rebuildSdp(sig: CompactSignal): RTCSessionDescriptionInit {
  const setup = sig.t === 'o' ? 'actpass' : 'active';
  const candidateLines = sig.c.map((entry, idx) => {
    const [host, port] = entry.split(':');
    const prio = 2113939711 - idx * 1000;
    return `a=candidate:${1000 + idx} 1 udp ${prio} ${host} ${port} typ host generation 0`;
  });

  const sdp = [
    'v=0',
    'o=- 123456789 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'a=group:BUNDLE 0',
    'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    ...candidateLines,
    `a=ice-ufrag:${sig.u}`,
    `a=ice-pwd:${sig.p}`,
    'a=ice-options:trickle',
    `a=fingerprint:sha-256 ${sig.f}`,
    `a=setup:${setup}`,
    'a=mid:0',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    '',
  ].join('\r\n');

  return {
    type: sig.t === 'o' ? 'offer' : 'answer',
    sdp,
  };
}

export function encodeSignal(desc: RTCSessionDescriptionInit): string {
  const compact = extractCompact(desc);
  const json = JSON.stringify(compact);
  return btoa(json);
}

export function decodeSignal(code: string): RTCSessionDescriptionInit {
  let raw = code.trim();
  if (raw.includes('p2p=')) {
    const match = raw.match(/p2p=([^&]+)/);
    if (match) raw = decodeURIComponent(match[1]);
  }
  const json = atob(raw);
  const parsed = JSON.parse(json) as CompactSignal & { s?: string };
  if (parsed.s) {
    return { type: parsed.t === 'o' ? 'offer' : 'answer', sdp: parsed.s };
  }
  return rebuildSdp(parsed);
}

function waitForIceComplete(pc: RTCPeerConnection, timeoutMs = 1500): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, timeoutMs);
    const onState = () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', onState);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', onState);
  });
}

export interface HostPeerSession {
  pc: RTCPeerConnection;
  dc: RTCDataChannel;
  offerCode: string;
  acceptAnswer: (answerCode: string) => Promise<void>;
  close: () => void;
}

export async function createHostPeerOffer(
  onMessage: (msg: ClientToServerMessage) => void,
  onOpen: () => void,
  onClose: () => void
): Promise<HostPeerSession> {
  const pc = new RTCPeerConnection({ iceServers: [] });
  const dc = pc.createDataChannel('uno_family', { ordered: true });

  dc.onopen = onOpen;
  dc.onclose = onClose;
  dc.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data as string) as ClientToServerMessage;
      onMessage(msg);
    } catch {
      // ignore malformed
    }
  };

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await waitForIceComplete(pc);

  const offerCode = encodeSignal(pc.localDescription!);

  return {
    pc,
    dc,
    offerCode,
    acceptAnswer: async (answerCode: string) => {
      const desc = decodeSignal(answerCode);
      await pc.setRemoteDescription(desc);
    },
    close: () => {
      dc.close();
      pc.close();
    },
  };
}

export interface ClientPeerSession {
  pc: RTCPeerConnection;
  answerCode: string;
  send: (msg: ClientToServerMessage) => void;
  close: () => void;
}

export async function acceptHostPeerOffer(
  offerCode: string,
  onMessage: (msg: ServerToClientMessage) => void,
  onOpen: () => void,
  onClose: () => void
): Promise<ClientPeerSession> {
  const pc = new RTCPeerConnection({ iceServers: [] });
  let activeChannel: RTCDataChannel | null = null;
  const queue: ClientToServerMessage[] = [];

  pc.ondatachannel = (ev) => {
    activeChannel = ev.channel;
    activeChannel.onopen = () => {
      while (queue.length > 0) {
        const next = queue.shift();
        if (next) activeChannel?.send(JSON.stringify(next));
      }
      onOpen();
    };
    activeChannel.onclose = onClose;
    activeChannel.onmessage = (msgEv) => {
      try {
        const parsed = JSON.parse(msgEv.data as string) as ServerToClientMessage;
        onMessage(parsed);
      } catch {
        // ignore
      }
    };
  };

  const remoteOffer = decodeSignal(offerCode);
  await pc.setRemoteDescription(remoteOffer);
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  await waitForIceComplete(pc);

  const answerCode = encodeSignal(pc.localDescription!);

  return {
    pc,
    answerCode,
    send: (msg: ClientToServerMessage) => {
      if (activeChannel && activeChannel.readyState === 'open') {
        activeChannel.send(JSON.stringify(msg));
      } else {
        queue.push(msg);
      }
    },
    close: () => {
      activeChannel?.close();
      pc.close();
    },
  };
}
