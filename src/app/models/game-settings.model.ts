export enum GameDifficulty {
    Easy = 'Easy',
    Medium = 'Medium',
    Stalker = 'Stalker',
    Hard = 'Hard',
}

export enum PlayerRank {
    Newbie = 'Newbie',
    Experienced = 'Experienced',
    Veteran = 'Veteran',
    Master = 'Master',
}

export const GAME_DIFFICULTIES: readonly GameDifficulty[] = [
    GameDifficulty.Easy,
    GameDifficulty.Medium,
    GameDifficulty.Stalker,
    GameDifficulty.Hard,
];

export const PLAYER_RANKS: readonly PlayerRank[] = [
    PlayerRank.Newbie,
    PlayerRank.Experienced,
    PlayerRank.Veteran,
    PlayerRank.Master,
];

export function isGameDifficulty(value: string): value is GameDifficulty {
    return (GAME_DIFFICULTIES as readonly string[]).includes(value);
}

export function isPlayerRank(value: string): value is PlayerRank {
    return (PLAYER_RANKS as readonly string[]).includes(value);
}
