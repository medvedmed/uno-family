import { GameAction, HouseRules, PlayerView } from '../engine/types';

export interface LobbyPlayer {
  playerId: string;
  name: string;
  avatar: string;
  connected: boolean;
}

export type ClientToServerMessage =
  | { type: 'HOST_CREATE_ROOM'; roomCode: string }
  | {
      type: 'JOIN_ROOM';
      roomCode: string;
      playerId: string;
      name: string;
      avatar: string;
    }
  | {
      type: 'CLIENT_ACTION';
      roomCode: string;
      playerId: string;
      action: GameAction;
    }
  | {
      type: 'HOST_LOBBY_UPDATE';
      roomCode: string;
      players: LobbyPlayer[];
      rules: HouseRules;
    }
  | {
      type: 'HOST_SYNC_PLAYER';
      roomCode: string;
      targetPlayerId: string;
      view: PlayerView;
    }
  | {
      type: 'HOST_ERROR';
      roomCode: string;
      targetPlayerId: string;
      message: string;
    }
  | { type: 'PING' };

export type ServerToClientMessage =
  | { type: 'ROOM_CREATED'; roomCode: string }
  | { type: 'ROOM_NOT_FOUND'; roomCode: string }
  | {
      type: 'PLAYER_JOINED';
      playerId: string;
      name: string;
      avatar: string;
    }
  | { type: 'PLAYER_DISCONNECTED'; playerId: string }
  | {
      type: 'LOBBY_STATE';
      roomCode: string;
      players: LobbyPlayer[];
      rules: HouseRules;
    }
  | { type: 'PLAYER_VIEW'; view: PlayerView }
  | {
      type: 'CLIENT_ACTION';
      playerId: string;
      action: GameAction;
    }
  | { type: 'ERROR_MESSAGE'; message: string }
  | { type: 'PONG' };
