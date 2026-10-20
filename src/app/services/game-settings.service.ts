import { Injectable, NgZone, signal } from '@angular/core';
import {
    GAME_DIFFICULTIES,
    GameDifficulty,
    isGameDifficulty,
    isPlayerRank,
    PLAYER_RANKS,
    PlayerRank,
} from '../models/game-settings.model';

const STORAGE_KEY = 'hoc-game-settings';

type StoredGameSettings = {
    difficulty?: unknown;
    rank?: unknown;
};

/**
 * Поточні складність і ранг гравця.
 * Генератори луту інжектять сервіс і читають значення для розрахунків.
 */
@Injectable({ providedIn: 'root' })
export class GameSettingsService {
    private readonly difficultyState = signal<GameDifficulty>(GameDifficulty.Stalker);
    private readonly rankState = signal<PlayerRank>(PlayerRank.Newbie);
    private readonly listeners = new Set<() => void>();

    readonly difficulty = this.difficultyState.asReadonly();
    readonly rank = this.rankState.asReadonly();
    readonly difficulties = GAME_DIFFICULTIES;
    readonly ranks = PLAYER_RANKS;

    constructor(private readonly ngZone: NgZone) {
        this.restore();
    }

    setDifficulty(value: GameDifficulty): void {
        if (value === this.difficultyState()) {
            return;
        }

        this.commit(() => this.difficultyState.set(value));
    }

    setRank(value: PlayerRank): void {
        if (value === this.rankState()) {
            return;
        }

        this.commit(() => this.rankState.set(value));
    }

    /** null або порожнє значення означає «будь-яка складність». */
    matchesDifficulty(value: string | null | undefined): boolean {
        return this.matchesToken(value, /^EGameDifficulty::/, this.difficultyState());
    }

    /** null, порожній рядок або порожній масив означають «будь-який ранг». */
    matchesRank(value: string | readonly string[] | null | undefined): boolean {
        if (value == null) {
            return true;
        }

        if (typeof value !== 'string') {
            if (value.length === 0) {
                return true;
            }

            return value.some((token) => this.matchesToken(token, /^ERank::/, this.rankState()));
        }

        return this.matchesToken(value, /^ERank::/, this.rankState());
    }

    /** Синхронно після зміни складності або рангу, ще до change detection. */
    onChange(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private commit(update: () => void): void {
        this.ngZone.run(() => {
            update();
            this.persist();

            for (const listener of this.listeners) {
                listener();
            }
        });
    }

    private matchesToken(value: string | null | undefined, prefix: RegExp, current: string): boolean {
        if (value == null || value.trim() === '') {
            return true;
        }

        const tokens = value
            .split(',')
            .map((token) => token.trim().replace(prefix, ''))
            .filter((token) => token.length > 0);

        if (tokens.length === 0) {
            return true;
        }

        return tokens.includes(current);
    }

    private restore(): void {
        const stored = this.readStorage();
        if (!stored) {
            return;
        }

        const difficulty = this.normalize(stored.difficulty, isGameDifficulty);
        const rank = this.normalize(stored.rank, isPlayerRank);

        if (difficulty) {
            this.difficultyState.set(difficulty);
        }

        if (rank) {
            this.rankState.set(rank);
        }
    }

    private persist(): void {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                difficulty: this.difficultyState(),
                rank: this.rankState(),
            }));
        } catch {
            // Приватний режим може заборонити запис. Вибір лишається на поточну сесію.
        }
    }

    private readStorage(): StoredGameSettings | null {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) {
                return null;
            }

            const parsed = JSON.parse(raw) as StoredGameSettings;
            return parsed && typeof parsed === 'object' ? parsed : null;
        } catch {
            return null;
        }
    }

    private normalize<T extends string>(value: unknown, guard: (value: string) => value is T): T | null {
        if (typeof value !== 'string') {
            return null;
        }

        const token = value.trim().replace(/^E(?:GameDifficulty|Rank)::/, '');
        return guard(token) ? token : null;
    }
}
