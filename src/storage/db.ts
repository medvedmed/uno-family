import { DEFAULT_HOUSE_RULES, GameMode, GameState, HouseRules } from '../engine/types';

export type ThemeMode = 'light' | 'dark';

export interface AppSettings {
  id: 'user_settings';
  playerId: string;
  playerName: string;
  playerAvatar: string;
  theme: ThemeMode;
  soundEnabled: boolean;
}

export interface GameHistoryEntry {
  id: string;
  playedAt: number;
  mode: GameMode;
  winnerName: string;
  winnerAvatar: string;
  rounds: number;
  players: { name: string; avatar: string; score: number; isAI: boolean }[];
}

export interface CustomRulePreset {
  id: string;
  name: string;
  rules: HouseRules;
}

export const AVATAR_OPTIONS = [
  '🦊', '🐼', '🦁', '🐸', '🐨', '🐯', '🐙', '🦄', '🐝', '🐢', '🦉', '🐳',
];

const DB_NAME = 'uno_family_db';
const DB_VERSION = 1;

function generatePlayerId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `pl_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `pl_${Math.random().toString(36).slice(2, 10)}`;
}

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'user_settings',
  playerId: generatePlayerId(),
  playerName: 'Player 1',
  playerAvatar: '🦊',
  theme: 'dark',
  soundEnabled: true,
};

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('activeGame')) {
        db.createObjectStore('activeGame', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('history')) {
        db.createObjectStore('history', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('presets')) {
        db.createObjectStore('presets', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const saved = await withStore<AppSettings | undefined>('settings', 'readonly', (s) =>
      s.get('user_settings')
    );
    if (saved) return saved;
    const initial = { ...DEFAULT_SETTINGS, playerId: generatePlayerId() };
    await saveSettings(initial);
    return initial;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  try {
    await withStore('settings', 'readwrite', (s) => s.put(settings));
  } catch {
    // Fallback ignored in SSR/test
  }
}

export async function saveActiveGame(state: GameState | null): Promise<void> {
  try {
    if (!state) {
      await withStore('activeGame', 'readwrite', (s) => s.delete('current'));
    } else {
      await withStore('activeGame', 'readwrite', (s) =>
        s.put({ key: 'current', state, savedAt: Date.now() })
      );
    }
  } catch {
    // ignore
  }
}

export async function loadActiveGame(): Promise<GameState | null> {
  try {
    const record = await withStore<{ key: string; state: GameState } | undefined>(
      'activeGame',
      'readonly',
      (s) => s.get('current')
    );
    return record?.state ?? null;
  } catch {
    return null;
  }
}

export async function addHistoryEntry(entry: GameHistoryEntry): Promise<void> {
  try {
    await withStore('history', 'readwrite', (s) => s.put(entry));
  } catch {
    // ignore
  }
}

export async function loadHistory(): Promise<GameHistoryEntry[]> {
  try {
    const all = await withStore<GameHistoryEntry[]>('history', 'readonly', (s) =>
      s.getAll()
    );
    return (all ?? []).sort((a, b) => b.playedAt - a.playedAt);
  } catch {
    return [];
  }
}

export async function clearHistory(): Promise<void> {
  try {
    await withStore('history', 'readwrite', (s) => s.clear());
  } catch {
    // ignore
  }
}

export async function saveRulePreset(preset: CustomRulePreset): Promise<void> {
  try {
    await withStore('presets', 'readwrite', (s) => s.put(preset));
  } catch {
    // ignore
  }
}

export async function loadRulePresets(): Promise<CustomRulePreset[]> {
  try {
    const list = await withStore<CustomRulePreset[]>('presets', 'readonly', (s) =>
      s.getAll()
    );
    return list && list.length > 0
      ? list
      : [
          {
            id: 'classic',
            name: 'Classic Family UNO',
            rules: DEFAULT_HOUSE_RULES,
          },
          {
            id: 'chaos',
            name: 'Family Chaos (+2/+4 Stack & 7-0)',
            rules: {
              ...DEFAULT_HOUSE_RULES,
              stackPlus2: true,
              stackPlus4: true,
              sevenZero: true,
              jumpIn: true,
            },
          },
        ];
  } catch {
    return [];
  }
}
