import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, Play, Users, Wifi, Copy, Check, Smartphone, Camera } from 'lucide-react';
import { applyAction, createGame, getPlayerView, getTableView } from '../engine/rules';
import { DEFAULT_HOUSE_RULES, GameEvent, GameState, HouseRules } from '../engine/types';
import { ClientToServerMessage, LobbyPlayer, ServerToClientMessage } from '../network/protocol';
import { LocalTransport, TransportStatus } from '../network/transport';
import { createHostPeerOffer, HostPeerSession } from '../network/webrtc';
import { soundFX } from '../utils/sound';
import { HouseRulesForm } from './HouseRulesForm';
import { QrScannerModal } from './QrScannerModal';
import { TabletopView } from './TabletopView';

interface FamilyTableHostProps {
  initialRules?: HouseRules;
  isDark: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onStateChange: (state: GameState | null) => void;
  onMatchFinished: (state: GameState) => void;
  onExit: () => void;
}

function generateRoomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function playHostSounds(events: GameEvent[]) {
  for (const ev of events) {
    if (ev.type === 'MATCH_WON' || ev.type === 'ROUND_WON') soundFX.playWin();
    else if (ev.type === 'UNO_CALLED') soundFX.playUno();
    else if (ev.type === 'DRAW_PENALTY' || ev.type === 'UNO_CAUGHT') soundFX.playPenalty();
    else if (ev.type === 'TURN_SKIPPED' || ev.type === 'DIRECTION_REVERSED') soundFX.playSpecial();
    else if (ev.type === 'CARD_PLAYED') soundFX.playCard();
    else if (ev.type === 'CARD_DRAWN') soundFX.playDraw();
  }
}

export const FamilyTableHost: React.FC<FamilyTableHostProps> = ({
  initialRules = DEFAULT_HOUSE_RULES,
  isDark,
  soundEnabled,
  onToggleSound,
  onStateChange,
  onMatchFinished,
  onExit,
}) => {
  const [roomCode] = useState<string>(() => generateRoomCode());
  const [rules, setRules] = useState<HouseRules>(initialRules);
  const [lobbyPlayers, setLobbyPlayers] = useState<LobbyPlayer[]>([]);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [transportStatus, setTransportStatus] = useState<TransportStatus>('connecting');
  const [joinUrl, setJoinUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${window.location.pathname}?join=${roomCode}`;
  });
  const [copied, setCopied] = useState(false);

  // Serverless WebRTC P2P state
  const [pairingTab, setPairingTab] = useState<'lan' | 'p2p'>('p2p');
  const [pendingPeer, setPendingPeer] = useState<HostPeerSession | null>(null);
  const [answerInput, setAnswerInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [p2pStatus, setP2pStatus] = useState<string | null>(null);
  const peerSessionsRef = useRef<Map<string, HostPeerSession>>(new Map());
  const handleHostMsgRef = useRef<(msg: ServerToClientMessage, peerSession?: HostPeerSession) => void>(() => {});

  const transportRef = useRef<LocalTransport | null>(null);
  const gameStateRef = useRef<GameState | null>(null);
  const rulesRef = useRef<HouseRules>(rules);
  const lobbyRef = useRef<LobbyPlayer[]>(lobbyPlayers);
  const recordedMatchRef = useRef(false);

  gameStateRef.current = gameState;
  rulesRef.current = rules;
  lobbyRef.current = lobbyPlayers;

  const sendToPlayer = (targetPlayerId: string, payload: ServerToClientMessage) => {
    const peer = peerSessionsRef.current.get(targetPlayerId);
    if (peer && peer.dc.readyState === 'open') {
      peer.dc.send(JSON.stringify(payload));
    }
  };

  const broadcastLobbyToPeers = (players: LobbyPlayer[], nextRules: HouseRules) => {
    const msg: ServerToClientMessage = {
      type: 'LOBBY_STATE',
      roomCode,
      players,
      rules: nextRules,
    };
    peerSessionsRef.current.forEach((peer) => {
      if (peer.dc.readyState === 'open') {
        peer.dc.send(JSON.stringify(msg));
      }
    });
  };

  const syncAllPlayers = (state: GameState) => {
    const transport = transportRef.current;
    for (const p of state.players) {
      if (p.isAI) continue;
      const view = getPlayerView(state, p.id);
      if (view) {
        transport?.send({
          type: 'HOST_SYNC_PLAYER',
          roomCode,
          targetPlayerId: p.id,
          view,
        });
        sendToPlayer(p.id, { type: 'PLAYER_VIEW', view });
      }
    }
  };

  useEffect(() => {
    fetch('/api/network-info')
      .then((r) => r.json())
      .then((data: { urls?: string[] }) => {
        if (data.urls && data.urls.length > 0) {
          setJoinUrl(`${data.urls[0]}/?join=${roomCode}`);
        }
      })
      .catch(() => {
        // Offline / static fallback uses current origin
      });
  }, [roomCode]);

  useEffect(() => {
    const transport = new LocalTransport('host', roomCode);
    transportRef.current = transport;

    const unsubStatus = transport.onStatus((s) => {
      setTransportStatus(s);
      if (s === 'connected') {
        transport.send({ type: 'HOST_CREATE_ROOM', roomCode });
      }
    });

    const processHostMessage = (msg: ServerToClientMessage, peerSession?: HostPeerSession) => {
      if (msg.type === 'PLAYER_JOINED') {
        soundFX.playTap();
        if (peerSession) {
          peerSessionsRef.current.set(msg.playerId, peerSession);
        }
        const active = gameStateRef.current;

        if (active) {
          const existing = active.players.find((p) => p.id === msg.playerId);
          if (existing) {
            const updated: GameState = {
              ...active,
              players: active.players.map((p) =>
                p.id === msg.playerId ? { ...p, connected: true } : p
              ),
            };
            setGameState(updated);
            onStateChange(updated);
            const view = getPlayerView(updated, msg.playerId);
            if (view) {
              transport.send({
                type: 'HOST_SYNC_PLAYER',
                roomCode,
                targetPlayerId: msg.playerId,
                view,
              });
              sendToPlayer(msg.playerId, { type: 'PLAYER_VIEW', view });
            }
          } else {
            transport.send({
              type: 'HOST_ERROR',
              roomCode,
              targetPlayerId: msg.playerId,
              message: 'Game already in progress.',
            });
            sendToPlayer(msg.playerId, {
              type: 'ERROR_MESSAGE',
              message: 'Game already in progress.',
            });
          }
          return;
        }

        // Lobby join
        setLobbyPlayers((prev) => {
          const exists = prev.find((p) => p.playerId === msg.playerId);
          let next: LobbyPlayer[];
          if (exists) {
            next = prev.map((p) =>
              p.playerId === msg.playerId
                ? { ...p, name: msg.name, avatar: msg.avatar, connected: true }
                : p
            );
          } else if (prev.length >= 6) {
            transport.send({
              type: 'HOST_ERROR',
              roomCode,
              targetPlayerId: msg.playerId,
              message: 'Table is full (max 6 players).',
            });
            sendToPlayer(msg.playerId, {
              type: 'ERROR_MESSAGE',
              message: 'Table is full (max 6 players).',
            });
            return prev;
          } else {
            next = [
              ...prev,
              {
                playerId: msg.playerId,
                name: msg.name,
                avatar: msg.avatar,
                connected: true,
              },
            ];
          }
          transport.send({
            type: 'HOST_LOBBY_UPDATE',
            roomCode,
            players: next,
            rules: rulesRef.current,
          });
          broadcastLobbyToPeers(next, rulesRef.current);
          return next;
        });
      } else if (msg.type === 'PLAYER_DISCONNECTED') {
        const active = gameStateRef.current;
        if (active) {
          const updated: GameState = {
            ...active,
            players: active.players.map((p) =>
              p.id === msg.playerId ? { ...p, connected: false } : p
            ),
          };
          setGameState(updated);
        } else {
          setLobbyPlayers((prev) => {
            const next = prev.map((p) =>
              p.playerId === msg.playerId ? { ...p, connected: false } : p
            );
            transport.send({
              type: 'HOST_LOBBY_UPDATE',
              roomCode,
              players: next,
              rules: rulesRef.current,
            });
            broadcastLobbyToPeers(next, rulesRef.current);
            return next;
          });
        }
      } else if (msg.type === 'CLIENT_ACTION') {
        const active = gameStateRef.current;
        if (!active) return;

        if ('playerId' in msg.action && msg.action.playerId !== msg.playerId) {
          return;
        }
        if (msg.action.type === 'CATCH_UNO' && msg.action.catcherId !== msg.playerId) {
          return;
        }

        const res = applyAction(active, msg.action);
        if (res.error) {
          transport.send({
            type: 'HOST_ERROR',
            roomCode,
            targetPlayerId: msg.playerId,
            message: res.error,
          });
          sendToPlayer(msg.playerId, { type: 'ERROR_MESSAGE', message: res.error });
          return;
        }

        playHostSounds(res.events);
        setGameState(res.state);
        onStateChange(res.state);
        syncAllPlayers(res.state);

        if (res.state.status === 'match_over' && !recordedMatchRef.current) {
          recordedMatchRef.current = true;
          onMatchFinished(res.state);
        }
      }
    };

    handleHostMsgRef.current = processHostMessage;
    const unsubMsg = transport.onMessage((msg) => processHostMessage(msg));

    return () => {
      unsubStatus();
      unsubMsg();
      transport.close();
      peerSessionsRef.current.forEach((p) => p.close());
    };
  }, [roomCode]);

  const handleCreateP2POffer = async () => {
    setP2pStatus('Generating invite code...');
    try {
      let session: HostPeerSession | null = null;
      session = await createHostPeerOffer(
        (clientMsg: ClientToServerMessage) => {
          if (clientMsg.type === 'JOIN_ROOM') {
            handleHostMsgRef.current(
              {
                type: 'PLAYER_JOINED',
                playerId: clientMsg.playerId,
                name: clientMsg.name,
                avatar: clientMsg.avatar,
              },
              session ?? undefined
            );
          } else if (clientMsg.type === 'CLIENT_ACTION') {
            handleHostMsgRef.current({
              type: 'CLIENT_ACTION',
              playerId: clientMsg.playerId,
              action: clientMsg.action,
            });
          }
        },
        () => {
          setPendingPeer(null);
          setAnswerInput('');
          setP2pStatus('Phone connected over local Wi-Fi!');
        },
        () => {
          setP2pStatus('A phone disconnected.');
        }
      );
      setPendingPeer(session);
      setP2pStatus('Ready! Have the phone paste or scan this invite.');
    } catch {
      setP2pStatus('Could not start WebRTC pairing.');
    }
  };

  const handleAcceptP2PAnswer = async () => {
    if (!pendingPeer || !answerInput.trim()) return;
    try {
      await pendingPeer.acceptAnswer(answerInput.trim());
      setP2pStatus('Connecting to phone...');
    } catch {
      setP2pStatus('Invalid reply code. Make sure you pasted the full code.');
    }
  };

  const handleRulesChange = (next: HouseRules) => {
    setRules(next);
    transportRef.current?.send({
      type: 'HOST_LOBBY_UPDATE',
      roomCode,
      players: lobbyPlayers,
      rules: next,
    });
    broadcastLobbyToPeers(lobbyPlayers, next);
  };

  const handleStartGame = () => {
    if (lobbyPlayers.length < 2) return;
    soundFX.playUno();
    recordedMatchRef.current = false;
    const state = createGame(
      `fam_${roomCode}_${Date.now()}`,
      'family',
      lobbyPlayers.map((p) => ({
        id: p.playerId,
        name: p.name,
        avatar: p.avatar,
        isAI: false,
        connected: p.connected,
      })),
      rules
    );
    setGameState(state);
    onStateChange(state);
    syncAllPlayers(state);
  };

  const handleHostAction = (action: Parameters<typeof applyAction>[1]) => {
    if (!gameState) return;
    const res = applyAction(gameState, action);
    if (!res.error) {
      playHostSounds(res.events);
      setGameState(res.state);
      onStateChange(res.state);
      syncAllPlayers(res.state);
    }
  };

  if (gameState) {
    return (
      <div className="h-screen w-full overflow-hidden">
        <TabletopView
          table={getTableView(gameState)}
          roomCode={roomCode}
          isDark={isDark}
          soundEnabled={soundEnabled}
          onToggleSound={onToggleSound}
          onExit={() => {
            onStateChange(null);
            onExit();
          }}
          onNextRound={() => handleHostAction({ type: 'NEXT_ROUND' })}
          onPlayAgain={handleStartGame}
        />
      </div>
    );
  }

  const bgMain = isDark ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900';
  const panelBg = isDark
    ? 'bg-slate-900 border-white/10'
    : 'bg-white border-slate-200 shadow-sm';

  return (
    <div className={`min-h-screen w-full p-4 sm:p-8 ${bgMain}`}>
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={onExit}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl font-bold text-sm cursor-pointer ${
              isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-200 hover:bg-slate-300'
            }`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Menu</span>
          </button>

          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-bold">
            <Wifi className="w-4 h-4" />
            <span>
              {transportStatus === 'connected'
                ? 'Local Wi-Fi Host Ready'
                : 'Starting Local Host...'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Serverless P2P (iPad Only) or Local Server QR */}
          <div className={`lg:col-span-5 rounded-3xl border p-5 flex flex-col items-center text-center ${panelBg}`}>
            <div className="grid grid-cols-2 gap-1.5 w-full p-1 rounded-2xl bg-black/20 mb-4">
              <button
                type="button"
                onClick={() => setPairingTab('p2p')}
                className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  pairingTab === 'p2p'
                    ? 'bg-emerald-500 text-white shadow'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                No-Server (iPad Only)
              </button>
              <button
                type="button"
                onClick={() => setPairingTab('lan')}
                className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  pairingTab === 'lan'
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                Local Wi-Fi Server
              </button>
            </div>

            {pairingTab === 'p2p' ? (
              <div className="w-full flex flex-col items-center space-y-3">
                <span className="text-xs font-black uppercase tracking-widest text-emerald-400">
                  Direct iPad ↔ Phone (No Mac/PC)
                </span>
                <p className="text-xs opacity-75">
                  Connect phones directly to this iPad over local Wi-Fi using WebRTC.
                </p>

                {!pendingPeer ? (
                  <button
                    type="button"
                    onClick={handleCreateP2POffer}
                    className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-white font-black text-sm shadow-lg cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>+ Invite Phone (Generate QR)</span>
                  </button>
                ) : (
                  <div className="w-full space-y-3">
                    <div className="bg-white p-3 rounded-2xl inline-block shadow-lg">
                      <QRCodeSVG
                        value={`${window.location.origin}${window.location.pathname}?p2p=${encodeURIComponent(pendingPeer.offerCode)}`}
                        size={165}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(pendingPeer.offerCode);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1800);
                      }}
                      className={`w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold cursor-pointer ${
                        isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? 'Copied Invite Code!' : 'Copy Invite Code for Phone'}</span>
                    </button>

                    <div className="text-left space-y-2 pt-2 border-t border-current/10">
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm shadow-lg cursor-pointer"
                      >
                        <Camera className="w-4 h-4" />
                        <span>2. Scan Phone&apos;s Reply QR</span>
                      </button>

                      <details className="text-xs opacity-80">
                        <summary className="cursor-pointer font-bold py-1">
                          Or paste reply code manually
                        </summary>
                        <textarea
                          rows={2}
                          value={answerInput}
                          onChange={(e) => setAnswerInput(e.target.value)}
                          placeholder="Paste reply code from phone..."
                          className={`w-full mt-1 px-3 py-2 rounded-xl text-xs font-mono outline-none border ${
                            isDark
                              ? 'bg-slate-800 border-white/15'
                              : 'bg-slate-50 border-slate-300'
                          }`}
                        />
                        <button
                          type="button"
                          disabled={!answerInput.trim()}
                          onClick={handleAcceptP2PAnswer}
                          className="w-full mt-1.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-white font-black text-xs cursor-pointer"
                        >
                          Connect Phone
                        </button>
                      </details>
                    </div>

                    <QrScannerModal
                      open={scannerOpen}
                      title="Scan Phone's Reply QR"
                      onClose={() => setScannerOpen(false)}
                      onScan={async (code) => {
                        setScannerOpen(false);
                        if (!pendingPeer) return;
                        try {
                          await pendingPeer.acceptAnswer(code.trim());
                          setP2pStatus('Connecting to phone...');
                        } catch {
                          setP2pStatus('Invalid reply QR. Try scanning again.');
                        }
                      }}
                    />
                  </div>
                )}

                {p2pStatus && (
                  <div className="text-xs font-bold text-amber-300 pt-1">{p2pStatus}</div>
                )}
              </div>
            ) : (
              <>
                <span className="text-xs font-black uppercase tracking-widest text-amber-400 mb-1">
                  iPad Virtual Table
                </span>
                <h2 className="text-xl font-black mb-2">Scan to Join on Phone</h2>
                <p className="text-xs opacity-70 mb-4">
                  Requires `npm run start:lan` running on a computer on the same Wi-Fi.
                </p>

                <div className="bg-white p-4 rounded-3xl shadow-lg mb-4">
                  <QRCodeSVG value={joinUrl} size={175} />
                </div>

                <div className="w-full rounded-2xl bg-amber-400/15 border border-amber-400/30 py-2.5 px-4 mb-3">
                  <div className="text-xs font-bold uppercase tracking-wider opacity-75">
                    Room Code
                  </div>
                  <div className="text-3xl font-black tracking-[0.2em] text-amber-400 mt-0.5">
                    {roomCode}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(joinUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold cursor-pointer ${
                    isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span className="truncate">{copied ? 'Copied Join Link!' : joinUrl}</span>
                </button>
              </>
            )}
          </div>

          {/* Right: Players & Rules */}
          <div className="lg:col-span-7 space-y-6">
            <div className={`rounded-3xl border p-6 ${panelBg}`}>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-amber-400" />
                  <h3 className="text-lg font-black">
                    Connected Players ({lobbyPlayers.length}/6)
                  </h3>
                </div>
                <span className="text-xs opacity-70">Need 2–6 players</span>
              </div>

              {lobbyPlayers.length === 0 ? (
                <div className="py-8 text-center text-sm opacity-60 border-2 border-dashed border-current/15 rounded-2xl">
                  Waiting for family members to scan the QR code on their phones...
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {lobbyPlayers.map((p) => (
                    <div
                      key={p.playerId}
                      className={`flex items-center gap-2.5 p-3 rounded-2xl border ${
                        isDark ? 'bg-slate-800/80 border-white/10' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <span className="text-2xl">{p.avatar}</span>
                      <div className="min-w-0">
                        <div className="font-bold text-sm truncate">{p.name}</div>
                        <div
                          className={`text-[11px] font-bold ${
                            p.connected ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {p.connected ? 'Ready' : 'Reconnecting'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={lobbyPlayers.length < 2}
                onClick={handleStartGame}
                className={`mt-5 w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-black text-base shadow-lg transition-all ${
                  lobbyPlayers.length >= 2
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-white cursor-pointer active:scale-[0.99]'
                    : isDark
                      ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <Play className="w-5 h-5 fill-current" />
                <span>
                  {lobbyPlayers.length < 2
                    ? `Waiting for ${2 - lobbyPlayers.length} more player${2 - lobbyPlayers.length === 1 ? '' : 's'}...`
                    : 'Deal Cards & Start Table'}
                </span>
              </button>
            </div>

            <div className={`rounded-3xl border p-6 ${panelBg}`}>
              <h3 className="text-lg font-black mb-3">Table House Rules</h3>
              <HouseRulesForm rules={rules} onChange={handleRulesChange} isDark={isDark} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
