import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Wifi, Loader2 } from 'lucide-react';
import { GameAction, HouseRules, PlayerView } from '../engine/types';
import { LobbyPlayer } from '../network/protocol';
import { LocalTransport, TransportStatus } from '../network/transport';
import { connectToPeerHost, PeerClientHandle } from '../network/peerRoom';
import { AVATAR_OPTIONS } from '../storage/db';
import { soundFX } from '../utils/sound';
import { PhoneHandView } from './PhoneHandView';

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
  playerId,
  defaultName,
  defaultAvatar,
  isDark,
  onExit,
}) => {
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

  const transportRef = useRef<LocalTransport | null>(null);
  const peerClientRef = useRef<PeerClientHandle | null>(null);

  useEffect(() => {
    if (!joinedRoom) return;

    const joinPayload = {
      type: 'JOIN_ROOM' as const,
      roomCode: joinedRoom,
      playerId,
      name: name.trim() || 'Player',
      avatar,
    };

    const transport = new LocalTransport('client', joinedRoom, playerId);
    transportRef.current = transport;

    const unsubStatus = transport.onStatus((s) => {
      setStatus(s);
      if (s === 'connected') {
        transport.send(joinPayload);
      }
    });

    transport.send(joinPayload);

    const handleServerMessage = (msg: Parameters<Parameters<LocalTransport['onMessage']>[0]>[0]) => {
      if (msg.type === 'ROOM_NOT_FOUND') {
        // Ignore if PeerJS connects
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
    };

    const unsubMsg = transport.onMessage(handleServerMessage);

    const peerClient = connectToPeerHost(
      joinedRoom,
      handleServerMessage,
      () => {
        setStatus('connected');
        setErrorMsg(null);
        peerClient.send(joinPayload);
      },
      () => {
        setStatus('reconnecting');
      },
      (err) => {
        setErrorMsg((prev) => prev || err);
      }
    );
    peerClientRef.current = peerClient;

    return () => {
      unsubStatus();
      unsubMsg();
      transport.close();
      peerClient.close();
    };
  }, [joinedRoom, playerId, name, avatar]);

  const handleAction = (action: GameAction) => {
    if (!joinedRoom) return;
    soundFX.playCard();
    const msg = {
      type: 'CLIENT_ACTION' as const,
      roomCode: joinedRoom,
      playerId,
      action,
    };
    transportRef.current?.send(msg);
    peerClientRef.current?.send(msg);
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

        {!joinedRoom ? (
          <div className={`rounded-3xl border p-6 space-y-5 ${cardBg}`}>
            <div>
              <h2 className="text-2xl font-black">Join Family Table</h2>
              <p className="text-xs opacity-70 mt-1">
                Enter the 4-digit room code shown on the iPad table.
              </p>
            </div>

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

            <button
              type="button"
              disabled={!roomCode.trim()}
              onClick={() => {
                soundFX.playTap();
                setJoinedRoom(roomCode.trim().toUpperCase());
              }}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-red-600 to-amber-500 text-white font-black text-base shadow-lg disabled:opacity-40 cursor-pointer active:scale-[0.99]"
            >
              Join Table
            </button>
          </div>
        ) : (
          <div className={`rounded-3xl border p-6 text-center space-y-5 ${cardBg}`}>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-bold">
              <Wifi className="w-3.5 h-3.5" />
              <span>Room {joinedRoom}</span>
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
                setErrorMsg(null);
              }}
              className="text-xs font-bold opacity-70 hover:opacity-100 underline cursor-pointer"
            >
              Change Room or Name
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
