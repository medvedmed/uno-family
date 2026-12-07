import { useEffect, useState } from 'react';
import {
  Bot,
  Tablet,
  Smartphone,
  Sliders,
  History,
  Settings as SettingsIcon,
  Play,
  ArrowLeft,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  Trash2,
  WifiOff,
  RotateCcw,
} from 'lucide-react';
import { createGame } from './engine/rules';
import {
  AIDifficulty,
  DEFAULT_HOUSE_RULES,
  GameState,
  HouseRules,
} from './engine/types';
import {
  addHistoryEntry,
  AppSettings,
  AVATAR_OPTIONS,
  clearHistory,
  DEFAULT_SETTINGS,
  GameHistoryEntry,
  loadActiveGame,
  loadHistory,
  loadSettings,
  saveActiveGame,
  saveSettings,
} from './storage/db';
import { soundFX } from './utils/sound';
import { HouseRulesForm } from './components/HouseRulesForm';
import { SoloGameView } from './components/SoloGameView';
import { FamilyTableHost } from './components/FamilyTableHost';
import { FamilyPhoneClient } from './components/FamilyPhoneClient';
import { UnoCard } from './components/UnoCard';
import { DominoSoloView } from './components/DominoSoloView';
import { DominoTileView } from './components/DominoTile';
import { VoxelCameraView } from './components/VoxelCameraView';
import { createDominoGame } from './domino/rules';
import { DEFAULT_DOMINO_RULES, DominoMode, DominoRules, DominoState } from './domino/types';

type Screen =
  | 'menu'
  | 'family_choice'
  | 'family_host'
  | 'family_join'
  | 'solo_setup'
  | 'solo_game'
  | 'domino_setup'
  | 'domino_game'
  | 'craft_ar'
  | 'custom_game'
  | 'history'
  | 'settings';

const AI_NAMES = ['Luna', 'Max', 'Kiwi', 'Leo', 'Nova'];
const AI_AVATARS = ['🐼', '🦁', '🐸', '🦉', '🦄'];

export function App() {
  const [screen, setScreen] = useState<Screen>('menu');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<GameHistoryEntry[]>([]);
  const [savedGame, setSavedGame] = useState<GameState | null>(null);
  const [activeSoloGame, setActiveSoloGame] = useState<GameState | null>(null);

  // Solo / Custom setup state
  const [aiCount, setAiCount] = useState(3);
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('normal');
  const [customRules, setCustomRules] = useState<HouseRules>(DEFAULT_HOUSE_RULES);
  const [dominoRules, setDominoRules] = useState<DominoRules>(DEFAULT_DOMINO_RULES);
  const [activeDominoGame, setActiveDominoGame] = useState<DominoState | null>(null);
  const [joinCodeFromUrl, setJoinCodeFromUrl] = useState('');
  const [p2pOfferFromUrl, setP2pOfferFromUrl] = useState('');
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    loadSettings().then((s) => {
      setSettings(s);
      soundFX.enabled = s.soundEnabled;
    });
    loadHistory().then(setHistory);
    loadActiveGame().then((g) => {
      if (g && g.status !== 'match_over') {
        setSavedGame(g);
      }
    });

    // Check if opened via QR code (?join=1234 or ?p2p=...)
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const joinCode = params.get('join');
      const p2pOffer = params.get('p2p');
      if (p2pOffer) {
        setP2pOfferFromUrl(p2pOffer);
        setScreen('family_join');
      } else if (joinCode) {
        setJoinCodeFromUrl(joinCode.toUpperCase());
        setScreen('family_join');
      }
    }

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const isDark = settings.theme === 'dark';

  const updateSettings = (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    soundFX.enabled = next.soundEnabled;
    saveSettings(next);
  };

  const handleMatchFinished = async (state: GameState) => {
    const winner =
      state.players.find((p) => p.id === state.matchWinnerId) ??
      [...state.players].sort((a, b) => b.score - a.score)[0];

    const entry: GameHistoryEntry = {
      id: `hist_${Date.now()}`,
      playedAt: Date.now(),
      mode: state.mode,
      winnerName: winner?.name ?? 'Winner',
      winnerAvatar: winner?.avatar ?? '🏆',
      rounds: state.roundNumber,
      players: state.players
        .map((p) => ({
          name: p.name,
          avatar: p.avatar,
          score: p.score,
          isAI: p.isAI,
        }))
        .sort((a, b) => b.score - a.score),
    };

    await addHistoryEntry(entry);
    setHistory(await loadHistory());
    await saveActiveGame(null);
    setSavedGame(null);
  };

  const startDominoGame = (rulesToUse: DominoRules = dominoRules) => {
    soundFX.playUno();
    const oppNames = ['Karim', 'Yasmine', 'Sofiane'];
    const oppAvatars = ['🦁', '🐼', '🐸'];
    const oppCount = rulesToUse.mode === 'teams_2v2' ? 3 : rulesToUse.mode === 'ffa_3p' ? 2 : 1;
    const players = [
      {
        id: settings.playerId,
        name: settings.playerName || 'Player 1',
        avatar: settings.playerAvatar,
        isAI: false,
      },
      ...Array.from({ length: oppCount }, (_, i) => ({
        id: `dom_ai_${i + 1}`,
        name: oppNames[i % oppNames.length],
        avatar: oppAvatars[i % oppAvatars.length],
        isAI: true,
      })),
    ];
    const game = createDominoGame(`dom_${Date.now()}`, players, rulesToUse);
    setActiveDominoGame(game);
    setScreen('domino_game');
  };

  const startSoloGame = (rulesToUse: HouseRules = customRules) => {
    soundFX.playUno();
    const players = [
      {
        id: settings.playerId,
        name: settings.playerName || 'Player 1',
        avatar: settings.playerAvatar,
        isAI: false,
      },
      ...Array.from({ length: aiCount }, (_, i) => ({
        id: `ai_${i + 1}`,
        name: AI_NAMES[i % AI_NAMES.length],
        avatar: AI_AVATARS[i % AI_AVATARS.length],
        isAI: true,
        difficulty: aiDifficulty,
      })),
    ];

    const game = createGame(`solo_${Date.now()}`, 'solo', players, rulesToUse);
    setActiveSoloGame(game);
    setSavedGame(game);
    saveActiveGame(game);
    setScreen('solo_game');
  };

  if (screen === 'craft_ar') {
    return <VoxelCameraView onExit={() => setScreen('menu')} />;
  }

  if (screen === 'domino_game' && activeDominoGame) {
    return (
      <DominoSoloView
        initialState={activeDominoGame}
        humanPlayerId={settings.playerId}
        isDark={isDark}
        soundEnabled={settings.soundEnabled}
        onToggleSound={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
        onExit={() => setScreen('menu')}
        onRestart={() => startDominoGame(activeDominoGame.rules)}
      />
    );
  }

  if (screen === 'solo_game' && activeSoloGame) {
    return (
      <SoloGameView
        initialState={activeSoloGame}
        humanPlayerId={settings.playerId}
        isDark={isDark}
        soundEnabled={settings.soundEnabled}
        onToggleSound={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
        onStateChange={(next) => {
          setActiveSoloGame(next);
          setSavedGame(next.status === 'match_over' ? null : next);
          saveActiveGame(next.status === 'match_over' ? null : next);
        }}
        onMatchFinished={handleMatchFinished}
        onExit={() => setScreen('menu')}
        onRestart={() => startSoloGame(activeSoloGame.rules)}
      />
    );
  }

  if (screen === 'family_host') {
    return (
      <FamilyTableHost
        initialRules={customRules}
        isDark={isDark}
        soundEnabled={settings.soundEnabled}
        onToggleSound={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
        onStateChange={(next) => {
          setSavedGame(next && next.status !== 'match_over' ? next : null);
          saveActiveGame(next && next.status !== 'match_over' ? next : null);
        }}
        onMatchFinished={handleMatchFinished}
        onExit={() => setScreen('menu')}
      />
    );
  }

  if (screen === 'family_join') {
    return (
      <FamilyPhoneClient
        initialRoomCode={joinCodeFromUrl}
        initialP2POffer={p2pOfferFromUrl}
        playerId={settings.playerId}
        defaultName={settings.playerName}
        defaultAvatar={settings.playerAvatar}
        isDark={isDark}
        onExit={() => {
          setJoinCodeFromUrl('');
          setP2pOfferFromUrl('');
          setScreen('menu');
        }}
      />
    );
  }

  const bgPage = isDark
    ? 'bg-gradient-to-b from-blue-900 via-indigo-950 to-slate-950 text-white'
    : 'bg-gradient-to-b from-sky-100 via-amber-50 to-white text-slate-900';

  const cardSurface = isDark
    ? 'bg-white/10 backdrop-blur-md border-white/15'
    : 'bg-white border-slate-200 shadow-md';

  return (
    <div className={`min-h-screen w-full ${bgPage} transition-colors duration-200`}>
      <div className="max-w-3xl mx-auto px-4 py-6 sm:py-10">
        {/* Top Bar */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <span className="text-2xl">{settings.playerAvatar}</span>
            <span className="font-bold text-sm">{settings.playerName}</span>
            {isOffline && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                <WifiOff className="w-3 h-3" /> Offline Ready
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundFX.playTap();
                updateSettings({ soundEnabled: !settings.soundEnabled });
              }}
              className={`btn-3d p-2.5 rounded-xl border cursor-pointer ${cardSurface}`}
              aria-label="Toggle sound"
            >
              {settings.soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                soundFX.playTap();
                updateSettings({ theme: isDark ? 'light' : 'dark' });
              }}
              className={`btn-3d p-2.5 rounded-xl border cursor-pointer ${cardSurface}`}
              aria-label="Toggle theme"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* MAIN MENU */}
        {screen === 'menu' && (
          <div className="space-y-6">
            {/* Hero Header with Mini Physical Card Fan */}
            <div className="flex flex-col items-center text-center pt-2 pb-4">
              <div className="flex items-center justify-center -space-x-4 mb-5">
                <div className="-rotate-12">
                  <UnoCard card={{ id: 'm1', color: 'red', value: '7' }} size="sm" />
                </div>
                <div className="-rotate-4 -translate-y-1">
                  <UnoCard card={{ id: 'm2', color: 'blue', value: 'reverse' }} size="sm" />
                </div>
                <div className="rotate-6">
                  <UnoCard card={{ id: 'm3', color: 'wild', value: 'wild4' }} size="sm" />
                </div>
                <div className="rotate-14 translate-y-1">
                  <UnoCard card={{ id: 'm4', color: 'yellow', value: 'draw2' }} size="sm" />
                </div>
              </div>

              <h1 className="text-4xl sm:text-5xl font-black tracking-tight drop-shadow">
                UNO <span className="text-amber-400">Family</span>
              </h1>
              <p className="text-sm opacity-80 mt-2 max-w-md">
                Gather around the iPad table with smartphones, or play solo offline with lively opponents.
              </p>
            </div>

            {/* Resume Interrupted Game */}
            {savedGame && savedGame.mode === 'solo' && (
              <button
                type="button"
                onClick={() => {
                  soundFX.playTap();
                  setActiveSoloGame(savedGame);
                  setScreen('solo_game');
                }}
                className="btn-3d w-full flex items-center justify-between p-4 rounded-3xl bg-amber-400 border-b-4 border-amber-600 text-slate-950 font-black shadow-xl hover:brightness-105 cursor-pointer"
              >
                <div className="flex items-center gap-3 text-left">
                  <RotateCcw className="w-6 h-6" />
                  <div>
                    <div className="text-base">Resume Interrupted Solo Game</div>
                    <div className="text-xs font-bold opacity-75">
                      Round {savedGame.roundNumber} • {savedGame.players.length} players
                    </div>
                  </div>
                </div>
                <Play className="w-5 h-5 fill-current" />
              </button>
            )}

            {/* Primary Mode Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => {
                  soundFX.playTap();
                  setScreen('family_choice');
                }}
                className="btn-3d group relative overflow-hidden p-6 rounded-3xl bg-gradient-to-br from-rose-500 to-red-600 border-b-4 border-red-800 text-white text-left shadow-xl hover:brightness-105 cursor-pointer"
              >
                <Tablet className="w-9 h-9 mb-3 opacity-95" />
                <div className="text-xl font-black">UNO Family Table</div>
                <p className="text-xs text-white/90 mt-1">
                  iPad virtual tabletop + smartphones as private hands over local Wi-Fi.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundFX.playTap();
                  setScreen('solo_setup');
                }}
                className="btn-3d group relative overflow-hidden p-6 rounded-3xl bg-gradient-to-br from-sky-500 to-blue-600 border-b-4 border-blue-800 text-white text-left shadow-xl hover:brightness-105 cursor-pointer"
              >
                <Bot className="w-9 h-9 mb-3 opacity-95" />
                <div className="text-xl font-black">UNO Play Solo</div>
                <p className="text-xs text-white/90 mt-1">
                  1–5 lively local opponents. Play until first player finishes cards!
                </p>
              </button>
            </div>

            {/* Second Game: Domino Algérien */}
            <button
              type="button"
              onClick={() => {
                soundFX.playTap();
                setScreen('domino_setup');
              }}
              className="btn-3d w-full flex items-center justify-between gap-4 p-5 rounded-3xl bg-gradient-to-r from-emerald-500 via-teal-600 to-emerald-700 border-b-4 border-emerald-900 text-white text-left shadow-xl hover:brightness-105 cursor-pointer"
            >
              <div>
                <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-black uppercase tracking-wider mb-1.5">
                  🇩🇿 Dominoes
                </div>
                <div className="text-xl sm:text-2xl font-black">Domino Algérien</div>
                <p className="text-xs text-white/90 mt-0.5">
                  2v2 Teams, 1v1, or 3-Player • Double-Six [6|6] &amp; Fermé scoring!
                </p>
              </div>
              <div className="shrink-0 rotate-6">
                <DominoTileView a={6} b={6} compact />
              </div>
            </button>

            {/* Third Game: Craft AR (Camera Minecraft Builder) */}
            <button
              type="button"
              onClick={() => {
                soundFX.playTap();
                setScreen('craft_ar');
              }}
              className="btn-3d w-full flex items-center justify-between gap-4 p-5 rounded-3xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 border-b-4 border-amber-800 text-white text-left shadow-xl hover:brightness-105 cursor-pointer"
            >
              <div>
                <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-black uppercase tracking-wider mb-1.5">
                  📷 AR Camera
                </div>
                <div className="text-xl sm:text-2xl font-black">Craft AR Builder</div>
                <p className="text-xs text-white/90 mt-0.5">
                  Build 3D blocks through your camera—stays anchored &amp; saved even when you move away!
                </p>
              </div>
              <div className="shrink-0 text-4xl">🧱</div>
            </button>

            {/* Secondary Menu Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => {
                  soundFX.playTap();
                  setScreen('custom_game');
                }}
                className={`flex items-center gap-3 p-4 rounded-2xl border text-left hover:border-amber-400/60 transition-colors cursor-pointer ${cardSurface}`}
              >
                <Sliders className="w-5 h-5 text-emerald-400 shrink-0" />
                <div>
                  <div className="font-black text-sm">Custom Game</div>
                  <div className="text-xs opacity-65">House rules</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundFX.playTap();
                  setScreen('history');
                }}
                className={`flex items-center gap-3 p-4 rounded-2xl border text-left hover:border-amber-400/60 transition-colors cursor-pointer ${cardSurface}`}
              >
                <History className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <div className="font-black text-sm">Game History</div>
                  <div className="text-xs opacity-65">{history.length} matches</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundFX.playTap();
                  setScreen('settings');
                }}
                className={`flex items-center gap-3 p-4 rounded-2xl border text-left hover:border-amber-400/60 transition-colors cursor-pointer ${cardSurface}`}
              >
                <SettingsIcon className="w-5 h-5 text-sky-400 shrink-0" />
                <div>
                  <div className="font-black text-sm">Settings</div>
                  <div className="text-xs opacity-65">Profile & theme</div>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* FAMILY TABLE CHOICE */}
        {screen === 'family_choice' && (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => setScreen('menu')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-bold border cursor-pointer ${cardSurface}`}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <h2 className="text-2xl font-black">Family Table Mode</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => {
                  soundFX.playTap();
                  setScreen('family_host');
                }}
                className="p-6 rounded-3xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white text-left shadow-xl hover:brightness-105 cursor-pointer"
              >
                <Tablet className="w-10 h-10 mb-3" />
                <div className="text-xl font-black">Host Table (iPad)</div>
                <p className="text-xs text-white/85 mt-1">
                  Display the shared virtual card table and QR code for phones to join.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundFX.playTap();
                  setScreen('family_join');
                }}
                className="p-6 rounded-3xl bg-gradient-to-br from-amber-500 to-orange-600 text-white text-left shadow-xl hover:brightness-105 cursor-pointer"
              >
                <Smartphone className="w-10 h-10 mb-3" />
                <div className="text-xl font-black">Join on Phone</div>
                <p className="text-xs text-white/85 mt-1">
                  Enter the room code from the iPad to hold your private cards.
                </p>
              </button>
            </div>
          </div>
        )}

        {/* DOMINO ALGÉRIEN SETUP */}
        {screen === 'domino_setup' && (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => setScreen('menu')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-bold border cursor-pointer ${cardSurface}`}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <div className={`rounded-3xl border p-6 space-y-6 ${cardSurface}`}>
              <div>
                <h2 className="text-2xl font-black">🇩🇿 Domino Algérien</h2>
                <p className="text-xs opacity-75 mt-1">
                  28-tile Double-Six set • [6|6] opens Round 1 • Lowest pips wins Fermé!
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-2">
                  Game Format
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'teams_2v2', label: '2v2 Teams' },
                      { id: 'solo_1v1', label: '1v1' },
                      { id: 'ffa_3p', label: '3 Players' },
                    ] as { id: DominoMode; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDominoRules({ ...dominoRules, mode: m.id })}
                      className={`py-3 rounded-2xl font-black text-sm transition-all cursor-pointer ${
                        dominoRules.mode === m.id
                          ? 'bg-emerald-500 text-white shadow'
                          : isDark
                            ? 'bg-white/10 hover:bg-white/15'
                            : 'bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-2">
                  Match Goal
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { val: 100, label: '100 pts' },
                    { val: 150, label: '150 pts' },
                    { val: 0, label: '1 Round' },
                  ].map((g) => (
                    <button
                      key={g.val}
                      type="button"
                      onClick={() => setDominoRules({ ...dominoRules, targetScore: g.val })}
                      className={`py-3 rounded-2xl font-black text-sm transition-all cursor-pointer ${
                        dominoRules.targetScore === g.val
                          ? 'bg-amber-400 text-slate-950 shadow'
                          : isDark
                            ? 'bg-white/10 hover:bg-white/15'
                            : 'bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => startDominoGame(dominoRules)}
                className="btn-3d w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 border-b-4 border-emerald-800 text-white font-black text-base shadow-lg hover:brightness-110 cursor-pointer"
              >
                Deal Dominoes &amp; Start!
              </button>
            </div>
          </div>
        )}

        {/* SOLO AI SETUP */}
        {screen === 'solo_setup' && (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => setScreen('menu')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-bold border cursor-pointer ${cardSurface}`}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <div className={`rounded-3xl border p-6 space-y-6 ${cardSurface}`}>
              <div>
                <h2 className="text-2xl font-black">Play Against AI</h2>
                <p className="text-xs opacity-70 mt-1">
                  100% offline local AI opponents.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-2">
                  AI Opponents ({aiCount})
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setAiCount(n)}
                      className={`py-3 rounded-2xl font-black text-base transition-all cursor-pointer ${
                        aiCount === n
                          ? 'bg-blue-600 text-white shadow'
                          : isDark
                            ? 'bg-slate-800 hover:bg-slate-700'
                            : 'bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-2">
                  Difficulty
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['easy', 'normal', 'hard'] as AIDifficulty[]).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => setAiDifficulty(diff)}
                      className={`py-3 rounded-2xl font-black text-sm capitalize transition-all cursor-pointer ${
                        aiDifficulty === diff
                          ? 'bg-emerald-500 text-white shadow'
                          : isDark
                            ? 'bg-slate-800 hover:bg-slate-700'
                            : 'bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      {diff}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => startSoloGame(customRules)}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-black text-base shadow-lg hover:brightness-110 cursor-pointer"
              >
                Deal Cards & Start Solo Match
              </button>
            </div>
          </div>
        )}

        {/* CUSTOM GAME */}
        {screen === 'custom_game' && (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => setScreen('menu')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-bold border cursor-pointer ${cardSurface}`}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <div className={`rounded-3xl border p-6 space-y-5 ${cardSurface}`}>
              <div>
                <h2 className="text-2xl font-black">Custom House Rules</h2>
                <p className="text-xs opacity-70 mt-1">
                  Rules configured here apply to both Solo AI and Family Table Host.
                </p>
              </div>

              <HouseRulesForm
                rules={customRules}
                onChange={setCustomRules}
                isDark={isDark}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => startSoloGame(customRules)}
                  className="py-3.5 px-5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black shadow cursor-pointer"
                >
                  Play Solo with These Rules
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('family_host')}
                  className="py-3.5 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black shadow cursor-pointer"
                >
                  Host Family Table
                </button>
              </div>
            </div>
          </div>
        )}

        {/* GAME HISTORY */}
        {screen === 'history' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setScreen('menu')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-bold border cursor-pointer ${cardSurface}`}
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>

              {history.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await clearHistory();
                    setHistory([]);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/15 text-red-400 text-xs font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            <h2 className="text-2xl font-black">Game History</h2>

            {history.length === 0 ? (
              <div className={`rounded-3xl border p-8 text-center opacity-70 ${cardSurface}`}>
                No completed matches yet. Finish a Solo or Family Table match to see scores here!
              </div>
            ) : (
              <div className="space-y-3">
                {history.map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-2xl border p-4 space-y-2 ${cardSurface}`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 font-black">
                        <span className="text-xl">{entry.winnerAvatar}</span>
                        <span>{entry.winnerName} Won!</span>
                      </div>
                      <span className="text-xs opacity-60">
                        {entry.mode === 'family' ? 'Family Table' : 'Solo AI'} •{' '}
                        {entry.rounds} {entry.rounds === 1 ? 'round' : 'rounds'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {entry.players.map((p, i) => (
                        <span
                          key={i}
                          className={`text-xs px-2.5 py-1 rounded-full font-bold ${
                            isDark ? 'bg-slate-800' : 'bg-slate-100'
                          }`}
                        >
                          {p.avatar} {p.name}: {p.score} pts
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SETTINGS */}
        {screen === 'settings' && (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => setScreen('menu')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-bold border cursor-pointer ${cardSurface}`}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <div className={`rounded-3xl border p-6 space-y-5 ${cardSurface}`}>
              <h2 className="text-2xl font-black">Settings</h2>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-1.5">
                  Player Name
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={settings.playerName}
                  onChange={(e) => updateSettings({ playerName: e.target.value })}
                  className={`w-full px-4 py-3 rounded-2xl font-bold outline-none border ${
                    isDark
                      ? 'bg-slate-800 border-white/15'
                      : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-2">
                  Avatar
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {AVATAR_OPTIONS.map((av) => (
                    <button
                      key={av}
                      type="button"
                      onClick={() => {
                        soundFX.playTap();
                        updateSettings({ playerAvatar: av });
                      }}
                      className={`text-2xl py-2 rounded-xl cursor-pointer ${
                        settings.playerAvatar === av
                          ? 'bg-amber-400/25 ring-2 ring-amber-400'
                          : isDark
                            ? 'bg-slate-800'
                            : 'bg-slate-100'
                      }`}
                    >
                      {av}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({ theme: isDark ? 'light' : 'dark' })
                  }
                  className={`flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold border cursor-pointer ${cardSurface}`}
                >
                  {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
                  <span>{isDark ? 'Light Theme' : 'Dark Theme'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateSettings({ soundEnabled: !settings.soundEnabled })
                  }
                  className={`flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold border cursor-pointer ${cardSurface}`}
                >
                  {settings.soundEnabled ? (
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-slate-400" />
                  )}
                  <span>Sound: {settings.soundEnabled ? 'On' : 'Off'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
