import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Stash, StashGenerator, StashPrototype } from '../../../models/hoc/map-hoc';
import { isHocWeapon, Item } from '../../../models/item.model';
import { StuffItem } from '../../../models/stuff/stuff-item.model';
import { ItemTooltipComponent } from '../../tooltips/item-tooltip/item-tooltip.component';
import { HocInventoryItem } from "../hoc-inventory-item/hoc-inventory-item";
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
    imports: [TranslatePipe, HocInventoryItem, HocInventoryRandomItem],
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
        this.cdr.markForCheck();
    }

    private buildItems(): ItemSpawnInfo[] {
    const itemsByName = new Map(this.allItems.map(i => [i.uniqueName, i]));
    const generatorsByName = new Map(this.stashGenerators.map(g => [g.name, g]));

    const perSetting: Map<string, ItemSpawnInfo>[] = [];

    for (const setting of this.stash.itemGeneratorSettings ?? []) {
        if (!this.gameSettings.matchesRank(setting.playerRank)) continue;

        const result = this.buildForSetting(setting.itemGenerators ?? [], itemsByName, generatorsByName);
        if (result.size > 0) {
            perSetting.push(result);
        }
    }

    if (perSetting.length === 0) {
        return [];
    }

    // Записи settings вважаємо рівноймовірними варіантами: усереднюємо шанс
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

    return Array.from(merged.values())
        .map(m => ({
            item: m.item,
            chance: Math.round((m.sum / perSetting.length) * 10_000) / 100,
            min: m.min,
            max: m.max,
        }))
        .sort((a, b) => b.chance - a.chance);
}

// Шанси в межах одного запису settings: генератори незалежні, 1 − Π(1 − p)
private buildForSetting(
    generatorNames: string[],
    itemsByName: Map<string, Item>,
    generatorsByName: Map<string, StashGenerator>
): Map<string, ItemSpawnInfo> {
    const spawns = new Map<string, ItemSpawnInfo[]>();
    const processed = new Set<string>();

    for (const generatorName of generatorNames) {
        if (processed.has(generatorName)) continue;
        processed.add(generatorName);

        const generator = generatorsByName.get(generatorName);
        if (!generator) continue;

        for (const itemGen of generator.itemGenerators) {
            if (!itemGen.possibleItems) continue;
            if (!this.gameSettings.matchesDifficulty(itemGen.difficulty)) continue;

            const totalWeight = itemGen.possibleItems
                .reduce((s, p) => s + (p.weight > 0 ? p.weight : 0), 0);

            for (const p of itemGen.possibleItems) {
                if (p.minCount + p.maxCount === 0) continue;

                let chance = 0;
                if (p.weight > 0 && totalWeight > 0) {
                    chance = p.weight / totalWeight;
                } else if (p.chance > 0) {
                    chance = p.chance;
                }
                if (chance <= 0) continue;

                const item = itemsByName.get(p.name);
                if (!item) continue;

                const list = spawns.get(p.name) ?? [];
                list.push({ item, chance, min: p.minCount, max: p.maxCount });
                spawns.set(p.name, list);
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

}
