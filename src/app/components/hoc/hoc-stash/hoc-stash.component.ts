import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Stash, StashGenerator, StashPrototype } from '../../../models/hoc/map-hoc';
import { isHocWeapon, Item } from '../../../models/item.model';
import { StuffItem } from '../../../models/stuff/stuff-item.model';
import { ItemTooltipComponent } from '../../tooltips/item-tooltip/item-tooltip.component';
import { HiddenMarker } from '../../../models/hidden-marker.model';
import { HocInventoryRandomItem } from '../hoc-random-item/hoc-random-item';
import { GameSettingsService } from '../../../services/game-settings.service';

type ItemSpawnInfo = {
    chance: number;
    min: number;
    max: number;
    item: Item;
};

@Component({
    selector: 'app-hoc-stash',
    standalone: true,
    imports: [TranslatePipe, HocInventoryRandomItem],
    templateUrl: './hoc-stash.component.html',
    styleUrl: './hoc-stash.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class HocStashComponent {
    @Input() public stash: Stash;
    @Input() public allItems: Item[];
    @Input() public stashGenerators: StashGenerator[];
    @Input() public stashPrototypes: StashPrototype[];
    @Input() public shareUrl: string = '';
    @Input() public stashType: string = 'stash';
    public hiddenMarker: HiddenMarker;

    public items: ItemSpawnInfo[];
    public itemTooltipComponent: any = ItemTooltipComponent;

    private readonly gameSettings = inject(GameSettingsService);
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly destroyRef = inject(DestroyRef);

    public ngOnInit(): void {
        if (!this.stash || !this.allItems || !this.stashGenerators) {
            return;
        }

        this.hiddenMarker = new HiddenMarker();
        this.hiddenMarker.game = 'hoc';
        this.hiddenMarker.layerName = this.stashType;
        this.hiddenMarker.lat = this.stash.z;
        this.hiddenMarker.lng = this.stash.x;

        this.refreshItems();
        this.destroyRef.onDestroy(this.gameSettings.onChange(() => this.refreshItems()));
        console.log(this.stash);
    }

    private refreshItems(): void {
        if (!this.stash || !this.allItems || !this.stashGenerators) {
            return;
        }

        this.items = this.buildItems();
        this.items.sort((a, b) =>
            b.chance - a.chance ||
            b.item.area - a.item.area
        );
        this.cdr.markForCheck();
    }

    private buildItems(): ItemSpawnInfo[] {
        const itemsByName = this.indexItems(this.allItems);
        const generatorsByName = new Map(this.stashGenerators.map(g => [g.name, g]));
        const prototypesByName = new Map((this.stashPrototypes ?? []).map(p => [p.name, p]));

        const perSetting: Map<string, ItemSpawnInfo>[] = [];

        for (const setting of this.stash.itemGeneratorSettings ?? []) {
            const result = this.buildForSetting(
                setting.itemGenerators ?? [],
                itemsByName,
                generatorsByName
            );
            if (result.size > 0) {
                perSetting.push(result);
            }
        }

        const fromGenerators = this.averageSettings(perSetting);
        const fromPrototypes = this.buildPrototypeItems(itemsByName, prototypesByName);
        const fromItems = this.buildDirectItems(itemsByName);

        return this.mergeIndependent([fromGenerators, fromPrototypes, fromItems]);
    }

    /** Settings for the same rank are alternative rolls, so their chances are averaged. */
    private averageSettings(perSetting: Map<string, ItemSpawnInfo>[]): ItemSpawnInfo[] {
        if (perSetting.length === 0) {
            return [];
        }

        const merged = new Map<string, { item: Item; sum: number; min: number; max: number }>();

        for (const result of perSetting) {
            for (const [name, info] of result) {
                const cur = merged.get(name);
                if (cur) {
                    cur.sum += info.chance;
                    cur.min = Math.min(cur.min, info.min);
                    cur.max = Math.max(cur.max, info.max);
                } else {
                    merged.set(name, { item: info.item, sum: info.chance, min: info.min, max: info.max });
                }
            }
        }

        return Array.from(merged.values()).map(m => ({
            item: m.item,
            chance: Math.round((m.sum / perSetting.length) * 10_000) / 100,
            min: m.min,
            max: m.max,
        }));
    }

// Шанси в межах одного запису settings: генератори незалежні, 1 − Π(1 − p)
private buildForSetting(
    generatorNames: string[],
    itemsByName: Map<string, Item>,
    generatorsByName: Map<string, StashGenerator>
): Map<string, ItemSpawnInfo> {
    const spawns = new Map<string, ItemSpawnInfo[]>();
    const processed = new Set<string>();
    const queue = [...generatorNames];

    for (const generatorName of queue) {
        if (processed.has(generatorName)) continue;
        processed.add(generatorName);

        const generator = generatorsByName.get(generatorName);
        if (!generator?.itemGenerators) continue;

        for (const itemGen of generator.itemGenerators) {
            if (!itemGen.possibleItems) continue;
            if (!this.gameSettings.matchesDifficulty(itemGen.difficulty)) continue;
            // Null or empty playerRanks means the row spawns on every rank.
            if (!this.gameSettings.matchesRank(itemGen.playerRanks)) continue;

            const totalWeight = itemGen.possibleItems
                .reduce((s, p) => s + (p.weight > 0 ? p.weight : 0), 0);

            for (const p of itemGen.possibleItems) {
                const itemId = p.uniqueName || p.name;
                if (!itemId) continue;

                if (p.isArray) {
                    if (!processed.has(itemId) && (p.chance == null || p.chance >= 1)) {
                        queue.push(itemId);
                    }
                    continue;
                }

                if (p.minCount != null && p.maxCount != null && p.minCount + p.maxCount === 0) continue;

                let chance = 0;
                if (p.weight > 0 && totalWeight > 0) {
                    chance = p.weight / totalWeight;
                } else if (p.chance > 0) {
                    chance = p.chance;
                }
                if (chance <= 0) continue;

                const item = this.findItem(itemsByName, itemId);
                if (!item) continue;

                const list = spawns.get(itemId) ?? [];
                list.push({ item, chance, min: p.minCount ?? 1, max: p.maxCount ?? p.minCount ?? 1 });
                spawns.set(itemId, list);
            }
        }
    }

    const result = new Map<string, ItemSpawnInfo>();
    for (const [name, list] of spawns) {
        const none = list.reduce((acc, s) => acc * (1 - s.chance), 1);
        result.set(name, {
            item: list[0].item,
            chance: 1 - none,
            min: Math.min(...list.map(s => s.min)),
            max: Math.max(...list.map(s => s.max)),
        });
    }
    return result;
}

    /** Fixed stash contents. `probability: 0` in the data means a guaranteed item, not a failed roll. */
    private buildDirectItems(itemsByName: Map<string, Item>): ItemSpawnInfo[] {
        const merged = new Map<string, ItemSpawnInfo>();

        for (const entry of this.stash.items ?? []) {
            const item = this.findItem(itemsByName, entry.uniqueName);
            if (!item) continue;

            const count = entry.count > 0 ? entry.count : 1;
            const chance = entry.probability > 0 ? entry.probability * 100 : 100;
            const current = merged.get(item.uniqueName);

            if (current) {
                current.min += count;
                current.max += count;
                current.chance = Math.max(current.chance, chance);
            } else {
                merged.set(item.uniqueName, { item, chance, min: count, max: count });
            }
        }

        return Array.from(merged.values());
    }

    private buildPrototypeItems(
        itemsByName: Map<string, Item>,
        prototypesByName: Map<string, StashPrototype>
    ): ItemSpawnInfo[] {
        const spawns = new Map<string, ItemSpawnInfo[]>();

        for (const protoName of this.stash.stashPrototypes ?? []) {
            const proto = prototypesByName.get(protoName);
            if (!proto?.itemGenerators) continue;

            for (const generator of proto.itemGenerators) {
                if (!this.gameSettings.matchesRank(generator.rank)) continue;

                const blocks = [
                    ...(generator.consumablesParams ?? []),
                    ...(generator.grenadesParams ?? []),
                    ...(generator.primaryWeaponParams ?? []),
                    ...(generator.secondaryWeaponParams ?? []),
                    ...(generator.pistolWeaponParams ?? []),
                ];

                for (const block of blocks) {
                    this.addPrototypeBlock(block, itemsByName, spawns);
                }
            }
        }

        const result = new Map<string, ItemSpawnInfo>();
        for (const [name, list] of spawns) {
            const none = list.reduce((acc, spawn) => acc * (1 - spawn.chance), 1);
            result.set(name, {
                item: list[0].item,
                chance: (1 - none) * 100,
                min: Math.min(...list.map(spawn => spawn.min)),
                max: Math.max(...list.map(spawn => spawn.max)),
            });
        }

        return Array.from(result.values());
    }

    private addPrototypeBlock(
        block: { minSpawnChance?: number; maxSpawnChance?: number; items?: { name?: string; uniqueName?: string; chance?: number; weight?: number; minCount?: number; maxCount?: number }[] | null },
        itemsByName: Map<string, Item>,
        spawns: Map<string, ItemSpawnInfo[]>
    ): void {
        const entries = (block.items ?? []).filter(entry => {
            const id = entry.uniqueName || entry.name;
            return !!id && id !== 'empty';
        });
        if (entries.length === 0) return;

        const minSpawn = block.minSpawnChance ?? 0;
        const maxSpawn = block.maxSpawnChance ?? 0;
        // Both zero means guaranteed main loot, not "never spawns".
        const spawnChance = maxSpawn <= 0 && minSpawn <= 0
            ? 1
            : (minSpawn + maxSpawn) / 2;
        if (spawnChance <= 0) return;

        const totalWeight = entries.reduce((sum, entry) => sum + (entry.weight && entry.weight > 0 ? entry.weight : 0), 0);

        for (const entry of entries) {
            const id = entry.uniqueName || entry.name;
            if (!id) continue;

            let share = 0;
            if (entry.weight && entry.weight > 0 && totalWeight > 0) {
                share = entry.weight / totalWeight;
            } else if (entry.chance && entry.chance > 0) {
                share = entry.chance;
            } else if (totalWeight === 0 && entries.length === 1) {
                share = 1;
            }
            if (share <= 0) continue;

            const item = this.findItem(itemsByName, id);
            if (!item) continue;

            const list = spawns.get(item.uniqueName) ?? [];
            list.push({
                item,
                chance: Math.min(1, spawnChance * share),
                min: entry.minCount ?? 1,
                max: entry.maxCount ?? entry.minCount ?? 1,
            });
            spawns.set(item.uniqueName, list);
        }
    }

    private mergeIndependent(lists: ItemSpawnInfo[][]): ItemSpawnInfo[] {
        const merged = new Map<string, { item: Item; miss: number; min: number; max: number }>();

        for (const list of lists) {
            for (const info of list) {
                const miss = 1 - Math.min(1, Math.max(0, info.chance / 100));
                const cur = merged.get(info.item.uniqueName);
                if (cur) {
                    cur.miss *= miss;
                    cur.min = Math.min(cur.min, info.min);
                    cur.max = Math.max(cur.max, info.max);
                } else {
                    merged.set(info.item.uniqueName, { item: info.item, miss, min: info.min, max: info.max });
                }
            }
        }

        return Array.from(merged.values())
            .map(entry => ({
                item: entry.item,
                chance: Math.round((1 - entry.miss) * 10_000) / 100,
                min: entry.min,
                max: entry.max,
            }))
            .filter(entry => entry.chance > 0)
            .sort((a, b) => b.chance - a.chance);
    }

    private indexItems(items: Item[]): Map<string, Item> {
        const index = new Map<string, Item>();
        for (const item of items) {
            index.set(item.uniqueName, item);
            index.set(item.uniqueName.toLowerCase(), item);
        }
        return index;
    }

    private findItem(index: Map<string, Item>, id: string): Item | undefined {
        return index.get(id) ?? index.get(id.toLowerCase());
    }

}
