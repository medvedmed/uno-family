import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, Wifi, Loader2, Copy, Check, Camera } from 'lucide-react';
import { GameAction, HouseRules, PlayerView } from '../engine/types';
import { LobbyPlayer } from '../network/protocol';
import { LocalTransport, TransportStatus } from '../network/transport';
import { acceptHostPeerOffer, ClientPeerSession } from '../network/webrtc';
import { AVATAR_OPTIONS } from '../storage/db';
import { soundFX } from '../utils/sound';
import { PhoneHandView } from './PhoneHandView';
import { QrScannerModal } from './QrScannerModal';

interface FamilyPhoneClientProps {
  initialRoomCode?: string;
  initialP2POffer?: string;
  playerId: string;
  defaultName: string;
  defaultAvatar: string;
  isDark: boolean;
  onExit: () => void;
}

export const FamilyPhoneClient: React.FC<FamilyPhoneClientProps> = ({
  initialRoomCode = '',
  initialP2POffer = '',
  playerId,
  defaultName,
  defaultAvatar,
  isDark,
  onExit,
}) => {
  const [joinMode, setJoinMode] = useState<'p2p' | 'lan'>(
    initialRoomCode && !initialP2POffer ? 'lan' : 'p2p'
  );
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [name, setName] = useState(defaultName);
  const [avatar, setAvatar] = useState(defaultAvatar);
  const [joinedRoom, setJoinedRoom] = useState<string | null>(
    initialRoomCode ? initialRoomCode.toUpperCase() : null
  );
  const [lobbyPlayers, setLobbyPlayers] = useState<LobbyPlayer[]>([]);
  const [lobbyRules, setLobbyRules] = useState<HouseRules | null>(null);
  const [playerView, setPlayerView] = useState<PlayerView | null>(null);
  const [status, setStatus] = useState<TransportStatus>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Serverless P2P state
  const [offerInput, setOfferInput] = useState(initialP2POffer);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [p2pSession, setP2pSession] = useState<ClientPeerSession | null>(null);
  const [p2pConnected, setP2pConnected] = useState(false);
  const [copiedAnswer, setCopiedAnswer] = useState(false);

  const transportRef = useRef<LocalTransport | null>(null);

  useEffect(() => {
    if (!joinedRoom) return;

    const transport = new LocalTransport('client', joinedRoom, playerId);
    transportRef.current = transport;

    const sendJoin = () => {
      transport.send({
        type: 'JOIN_ROOM',
        roomCode: joinedRoom,
        playerId,
        name: name.trim() || 'Player',
        avatar,
      });
    };

    const unsubStatus = transport.onStatus((s) => {
      setStatus(s);
      if (s === 'connected') {
        sendJoin();
      }
    });

    sendJoin();

    const unsubMsg = transport.onMessage((msg) => {
      if (msg.type === 'ROOM_NOT_FOUND') {
        setErrorMsg(`Room ${msg.roomCode} not found on this Wi-Fi. Check the code on the iPad.`);
      } else if (msg.type === 'ERROR_MESSAGE') {
        soundFX.playError();
        setErrorMsg(msg.message);
      } else if (msg.type === 'LOBBY_STATE') {
        setErrorMsg(null);
        setLobbyPlayers(msg.players);
        setLobbyRules(msg.rules);
      } else if (msg.type === 'PLAYER_VIEW') {
        setErrorMsg(null);
        setPlayerView(msg.view);
      }
    });

    return () => {
      unsubStatus();
      unsubMsg();
      transport.close();
    };
  }, [joinedRoom, playerId, name, avatar]);

  useEffect(() => {
    return () => {
      p2pSession?.close();
    };
  }, [p2pSession]);

  const connectWithOffer = async (rawOffer: string) => {
    if (!rawOffer.trim()) return;
    setErrorMsg(null);
    try {
      const session = await acceptHostPeerOffer(
        rawOffer.trim(),
        (msg) => {
          if (msg.type === 'ERROR_MESSAGE') {
            soundFX.playError();
            setErrorMsg(msg.message);
          } else if (msg.type === 'LOBBY_STATE') {
            setErrorMsg(null);
            setLobbyPlayers(msg.players);
            setLobbyRules(msg.rules);
          } else if (msg.type === 'PLAYER_VIEW') {
            setErrorMsg(null);
            setPlayerView(msg.view);
          }
        },
        () => {
          setP2pConnected(true);
          setStatus('connected');
          session.send({
            type: 'JOIN_ROOM',
            roomCode: 'P2P',
            playerId,
            name: name.trim() || 'Player',
            avatar,
          });
        },
        () => {
          setP2pConnected(false);
          setStatus('reconnecting');
        }
      );
      setP2pSession(session);
    } catch {
      setErrorMsg('Invalid invite code from iPad. Please paste the full invite code.');
    }
  };

  const handleAction = (action: GameAction) => {
    soundFX.playCard();
    if (p2pSession && p2pConnected) {
      p2pSession.send({
        type: 'CLIENT_ACTION',
        roomCode: 'P2P',
        playerId,
        action,
      });
      return;
    }
    if (!joinedRoom || !transportRef.current) return;
    transportRef.current.send({
      type: 'CLIENT_ACTION',
      roomCode: joinedRoom,
      playerId,
      action,
    });
  };

  if (playerView) {
    return (
      <PhoneHandView
        view={playerView}
        connectionStatus={status}
        onAction={handleAction}
        onExit={onExit}
        isDark={isDark}
      />
    );
  }

  const bgMain = isDark ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900';
  const cardBg = isDark
    ? 'bg-slate-900 border-white/10'
    : 'bg-white border-slate-200 shadow-sm';

  return (
    <div className={`min-h-screen w-full p-4 sm:p-6 flex flex-col justify-center ${bgMain}`}>
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={onExit}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-bold mb-5 cursor-pointer ${
            isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-200 hover:bg-slate-300'
          }`}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        {p2pSession && !p2pConnected ? (
          <div className={`rounded-3xl border p-6 text-center space-y-4 ${cardBg}`}>
            <span className="text-xs font-black uppercase tracking-widest text-emerald-400">
              Step 2: Send Reply to iPad
            </span>
            <h2 className="text-xl font-black">Show or Copy Reply Code</h2>
            <p className="text-xs opacity-75">
              Copy this reply code and paste it on the iPad (or let the iPad scan this QR).
            </p>

            <div className="bg-white p-3 rounded-2xl inline-block shadow-lg">
              <QRCodeSVG value={p2pSession.answerCode} size={160} />
            </div>

            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(p2pSession.answerCode);
                setCopiedAnswer(true);
                setTimeout(() => setCopiedAnswer(false), 1800);
              }}
              className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-white font-black text-sm shadow-lg cursor-pointer"
            >
              {copiedAnswer ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copiedAnswer ? 'Copied Reply Code!' : 'Copy Reply Code for iPad'}</span>
            </button>

            <div className="flex items-center justify-center gap-2 text-xs opacity-60">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Waiting for iPad to accept...</span>
            </div>
          </div>
        ) : !joinedRoom && !p2pConnected ? (
          <div className={`rounded-3xl border p-6 space-y-4 ${cardBg}`}>
            <div className="grid grid-cols-2 gap-1.5 w-full p-1 rounded-2xl bg-black/20">
              <button
                type="button"
                onClick={() => setJoinMode('p2p')}
                className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  joinMode === 'p2p'
                    ? 'bg-emerald-500 text-white shadow'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                No-Server (iPad Only)
              </button>
              <button
                type="button"
                onClick={() => setJoinMode('lan')}
                className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  joinMode === 'lan'
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                Room Code (Server)
              </button>
            </div>

            <div>
              <h2 className="text-2xl font-black">Join Family Table</h2>
              <p className="text-xs opacity-70 mt-1">
                {joinMode === 'p2p'
                  ? 'Paste the Invite Code from the iPad Host.'
                  : 'Enter the 4-digit room code shown on the iPad table.'}
              </p>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-bold">
                {errorMsg}
              </div>
            )}

            {joinMode === 'p2p' ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-white font-black text-sm shadow-lg cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Scan iPad&apos;s QR Code</span>
                </button>

                <details className="text-xs opacity-80">
                  <summary className="cursor-pointer font-bold py-1">
                    Or paste iPad invite code manually
                  </summary>
                  <textarea
                    rows={2}
                    value={offerInput}
                    onChange={(e) => setOfferInput(e.target.value)}
                    placeholder="Paste invite code from iPad..."
                    className={`w-full mt-1 px-3 py-2 rounded-xl text-xs font-mono outline-none border ${
                      isDark
                        ? 'bg-slate-800 border-white/15 focus:border-emerald-400'
                        : 'bg-slate-50 border-slate-300 focus:border-emerald-500'
                    }`}
                  />
                </details>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-1.5">
                  Room Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  placeholder="e.g. 4829"
                  className={`w-full px-4 py-3.5 rounded-2xl text-2xl font-black tracking-[0.2em] text-center outline-none border ${
                    isDark
                      ? 'bg-slate-800 border-white/15 focus:border-amber-400'
                      : 'bg-slate-50 border-slate-300 focus:border-amber-500'
                  }`}
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-1.5">
                Your Name
              </label>
              <input
                type="text"
                maxLength={16}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className={`w-full px-4 py-3 rounded-2xl font-bold outline-none border ${
                  isDark
                    ? 'bg-slate-800 border-white/15 focus:border-amber-400'
                    : 'bg-slate-50 border-slate-300 focus:border-amber-500'
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-2">
                Pick Avatar
              </label>
              <div className="grid grid-cols-6 gap-2">
                {AVATAR_OPTIONS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => setAvatar(av)}
                    className={`text-2xl py-2 rounded-xl transition-transform cursor-pointer ${
                      avatar === av
                        ? 'bg-amber-400/25 ring-2 ring-amber-400 scale-110'
                        : isDark
                          ? 'bg-slate-800 hover:bg-slate-700'
                          : 'bg-slate-100 hover:bg-slate-200'
                    }`}
                  >
                    {av}
                  </button>
                ))}
              </div>
            </div>

            {joinMode === 'p2p' ? (
              <button
                type="button"
                disabled={!offerInput.trim()}
                onClick={() => connectWithOffer(offerInput)}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-black text-base shadow-lg disabled:opacity-40 cursor-pointer"
              >
                Generate Reply QR
              </button>
            ) : (
              <button
                type="button"
                disabled={!roomCode.trim()}
                onClick={() => {
                  soundFX.playTap();
                  setJoinedRoom(roomCode.trim().toUpperCase());
                }}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-red-600 to-amber-500 text-white font-black text-base shadow-lg disabled:opacity-40 cursor-pointer"
              >
                Join Table
              </button>
            )}
          </div>
        ) : (
          <div className={`rounded-3xl border p-6 text-center space-y-5 ${cardBg}`}>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-bold">
              <Wifi className="w-3.5 h-3.5" />
              <span>{p2pConnected ? 'Direct P2P Connected' : `Room ${joinedRoom}`}</span>
            </div>

            <div className="text-5xl">{avatar}</div>
            <div>
              <h2 className="text-xl font-black">Joined as {name || 'Player'}</h2>
              <p className="text-xs opacity-70 mt-1">
                Waiting for the iPad host to start the game...
              </p>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-bold">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-center gap-2 text-xs opacity-60">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{lobbyPlayers.length} players at table</span>
            </div>

            {lobbyRules && (
              <div className="text-xs opacity-60 pt-2 border-t border-current/10">
                {lobbyRules.startingCards} cards •{' '}
                {lobbyRules.winningScore === 0
                  ? 'Single Round'
                  : `First to ${lobbyRules.winningScore} pts`}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setJoinedRoom(null);
                setP2pConnected(false);
                setP2pSession(null);
                setErrorMsg(null);
              }}
              className="text-xs font-bold opacity-70 hover:opacity-100 underline cursor-pointer"
            >
              Change Room or Name
            </button>
          </div>
        )}
      </div>

      <QrScannerModal
        open={scannerOpen}
        title="Scan iPad's QR Code"
        onClose={() => setScannerOpen(false)}
        onScan={(code) => {
          setScannerOpen(false);
          setOfferInput(code);
          connectWithOffer(code);
        }}
      />
    </div>
  );
};
