import { ClientToServerMessage, ServerToClientMessage } from './protocol';

interface SignalPayload {
  t: 'o' | 'a';
  s: string;
}

export function encodeSignal(desc: RTCSessionDescriptionInit): string {
  const payload: SignalPayload = {
    t: desc.type === 'offer' ? 'o' : 'a',
    s: desc.sdp ?? '',
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function decodeSignal(code: string): RTCSessionDescriptionInit {
  const clean = code.trim().replace(/^.*[#?]p2p=/, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json) as SignalPayload;
  return {
    type: parsed.t === 'o' ? 'offer' : 'answer',
    sdp: parsed.s,
  };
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
