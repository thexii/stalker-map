import { AfterViewInit, Component, ElementRef, Input, OnDestroy, ViewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { NgStyle, NgTemplateOutlet } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import Chart from 'chart.js/auto';
import { Item } from '../../../models/item.model';
import { HocArmorNumbers, HocArtifactSlotView, HocBonusView, HocSprite, HocUpgradeNodeView, HocUpgradePartView, HocWeaponNumbers } from '../../../models/hoc/upgrades';
import { HocUpgradeCatalog, REPAIR_RELATION_MODIFIER, REPAIR_RELATIONS, RepairRelation, armorBonuses, artifactSlotViews, buildUpgradeTree, repairModifierSum, simulateArmor, simulateWeapon, toggleUpgrade, upgradeCost, upgradeIdsForItem, weaponEffects } from '../../../utils/hoc-upgrades';
import { TooltipDirective } from '../../tooltips/tooltip.directive';
import { ItemTooltipComponent } from '../../tooltips/item-tooltip/item-tooltip.component';
import { HocUpgradeTooltipComponent } from '../hoc-upgrade-tooltip/hoc-upgrade-tooltip.component';
import { ItemPropertyNumberComponent } from '../../mechanic/item-property-number/item-property-number.component';
import { hocMechanicWeaponUrl } from '../../../utils/asset-url';

type WorkshopCategory = 'weapon' | 'armor';

interface StatRow {
    name: string;
    base: number;
    value: number;
    icon: string;
    unitKey?: string;
    unit?: string;
    spaceBeforeUnit: boolean;
    higherIsBetter: boolean;
}

@Component({
    selector: 'app-hoc-mechanic',
    imports: [TranslatePipe, NgStyle, NgTemplateOutlet, TooltipDirective, ItemPropertyNumberComponent],
    templateUrl: './hoc-mechanic.component.html',
    styleUrl: './hoc-mechanic.component.scss',
})
export class HocMechanicComponent implements AfterViewInit, OnDestroy {
    @Input() items: Item[] = [];
    @Input() catalog: HocUpgradeCatalog | null = null;
    /** Upgrade ids this technician can install. Null means every upgrade. */
    @Input() offeredUpgradeIds: string[] | null = null;
    @Input() mechanicName: string | null = null;
    /** Copied by the popup SID button. Read from the component instance, not the template. */
    @Input() sid = '';
    /** Copied by the popup share button. */
    @Input() shareUrl = '';

    public readonly BaseRepairCostModifier: number = 0.7;

    protected readonly upgradeTooltip = HocUpgradeTooltipComponent;
    protected readonly itemTooltip = ItemTooltipComponent;

    protected category: WorkshopCategory = 'weapon';
    protected itemQuery = '';
    protected upgradeable: Item[] = [];
    protected visibleItems: Item[] = [];
    protected selected: Item | null = null;
    protected selectedIds: string[] = [];
    protected tree: HocUpgradePartView[] = [];
    protected stats: StatRow[] = [];
    protected artifactSlots: HocArtifactSlotView[] = [];
    protected artifactSlotBase = 0;
    protected artifactSlotValue = 0;
    protected bonuses: HocBonusView[] = [];
    protected ammo: Item[] = [];
    protected selectedAmmoName: string | null = null;
    protected includeAmmoPrice = false;
    protected readonly repairRelations = REPAIR_RELATIONS;
    protected relation: RepairRelation = 'neutral';
    protected upgradePrice = 0;
    /** Sum of installed upgrade shares, in percent. */
    protected repairPercent = 0;
    protected showCharts = false;
    protected showFlatnessChart = false;
    protected weaponPortraitBroken = false;

    @ViewChild('flatnessCanvas') private flatnessCanvas?: ElementRef<HTMLCanvasElement>;
    @ViewChild('damageCanvas') private damageCanvas?: ElementRef<HTMLCanvasElement>;

    private installed = new Set<string>();
    private offered: Set<string> | null = null;
    private readonly ammoPriceSettingKey = 'hoc-include-ammo-price-in-shot';
    private readonly relationSettingKey = 'hoc-repair-relation';
    private baseCurve: HocWeaponNumbers | null = null;
    private upgradedCurve: HocWeaponNumbers | null = null;
    private flatnessChart?: Chart;
    private damageChart?: Chart;
    private readonly langChange: Subscription;

    constructor(private readonly translate: TranslateService) {
        this.langChange = this.translate.onLangChange.subscribe(() => this.refreshVisible());
    }

    ngOnInit(): void {
        this.activate();
    }

    ngAfterViewInit(): void {
        this.drawCharts();
    }

    ngOnDestroy(): void {
        this.langChange.unsubscribe();
        this.flatnessChart?.destroy();
        this.damageChart?.destroy();
    }

    /** Called after inputs are assigned, in case creation already ran change detection. */
    public activate(): void {
        this.includeAmmoPrice = localStorage.getItem(this.ammoPriceSettingKey) === 'true';
        const storedRelation = localStorage.getItem(this.relationSettingKey);
        if (storedRelation && (REPAIR_RELATIONS as readonly string[]).includes(storedRelation)) {
            this.relation = storedRelation as RepairRelation;
        }
        this.offered = this.offeredUpgradeIds ? new Set(this.offeredUpgradeIds) : null;
        this.refreshItems();
        if (!this.selected && this.visibleItems[0]) {
            this.selectItem(this.visibleItems[0]);
            return;
        }

        this.rebuild();
    }

    protected setRelation(relation: RepairRelation): void {
        if (this.relation === relation) {
            return;
        }

        this.relation = relation;
        localStorage.setItem(this.relationSettingKey, relation);
        this.rebuild();
    }

    protected setCategory(category: WorkshopCategory): void {
        if (this.category === category) {
            return;
        }

        this.category = category;
        this.selected = null;
        this.installed.clear();
        this.selectedAmmoName = null;
        this.refreshVisible();
        if (this.visibleItems[0]) {
            this.selectItem(this.visibleItems[0]);
            return;
        }

        this.rebuild();
    }

    protected get weaponPortrait(): string | null {
        if (this.selected?.category !== 'EItemType::Weapon' || this.weaponPortraitBroken) {
            return null;
        }

        return hocMechanicWeaponUrl(this.selected.uniqueName);
    }

    protected selectItem(item: Item): void {
        this.weaponPortraitBroken = false;
        this.selected = item;
        this.installed.clear();
        this.selectedAmmoName = null;
        this.selectedIds = this.idsFor(item);
        this.rebuild();
    }

    protected selectUpgrade(node: HocUpgradeNodeView): void {
        if (!this.catalog || node.locked) {
            return;
        }

        toggleUpgrade(node.id, this.installed, this.catalog);
        this.rebuild();
    }

    protected selectAmmo(item: Item): void {
        this.selectedAmmoName = item.uniqueName;
        this.rebuild();
    }

    protected setIncludeAmmoPrice(value: boolean): void {
        this.includeAmmoPrice = value;
        localStorage.setItem(this.ammoPriceSettingKey, String(value));
        this.rebuild();
    }

    protected setItemQuery(value: string): void {
        this.itemQuery = value;
        this.refreshVisible();
    }

    protected spriteStyle(sprite: HocSprite | null, displayWidth: number): Record<string, string> | null {
        if (!sprite || sprite.width <= 0) {
            return null;
        }

        const scale = displayWidth / sprite.width;

        return {
            width: `${sprite.width * scale}px`,
            height: `${sprite.height * scale}px`,
            'background-image': `url(/assets/images/${sprite.file})`,
            'background-position': `left ${-sprite.x * scale}px top ${-sprite.y * scale}px`,
            'background-size': `${sprite.atlasWidth * scale}px ${sprite.atlasHeight * scale}px`,
            'background-repeat': 'no-repeat',
        };
    }

    protected ammoRoundPrice(ammo: Item | null): number {
        if (!ammo) {
            return 0;
        }

        if (ammo.boxSize > 0) {
            return ammo.price / ammo.boxSize;
        }

        return ammo.price;
    }

    private refreshItems(): void {
        if (!this.catalog) {
            this.upgradeable = [];
            this.visibleItems = [];
            return;
        }

        this.upgradeable = this.items
            .filter((item) => this.idsFor(item).length > 0)
            .sort((left, right) => {
                const width = right.width - left.width;
                return width !== 0 ? width : right.area - left.area;
            });
        this.ensureCategoryHasItems();
        this.refreshVisible();
    }

    protected get mechanicLabelKey(): string | null {
        if (!this.mechanicName || this.mechanicName === 'sid_character_') {
            return null;
        }

        return this.mechanicName;
    }

    private idsFor(item: Item): string[] {
        if (!this.catalog) {
            return [];
        }

        const ids = upgradeIdsForItem(item, this.catalog);
        if (!this.offered) {
            return ids;
        }

        return ids.filter((id) => this.offered!.has(id));
    }

    private ensureCategoryHasItems(): void {
        const current = this.category === 'weapon' ? 'EItemType::Weapon' : 'EItemType::Armor';
        if (this.upgradeable.some((item) => item.category === current)) {
            return;
        }

        if (this.upgradeable.some((item) => item.category === 'EItemType::Weapon')) {
            this.category = 'weapon';
        } else if (this.upgradeable.some((item) => item.category === 'EItemType::Armor')) {
            this.category = 'armor';
        }
    }

    private refreshVisible(): void {
        const category = this.category === 'weapon' ? 'EItemType::Weapon' : 'EItemType::Armor';
        const query = this.itemQuery.trim().toLowerCase();
        this.visibleItems = this.upgradeable.filter((item) => {
            if (item.category !== category) {
                return false;
            }

            if (!query) {
                return true;
            }

            const name = String(this.translate.instant(item.localeName)).toLowerCase();
            return name.includes(query) || item.uniqueName.toLowerCase().includes(query);
        });
    }

    private rebuild(): void {
        this.tree = [];
        this.stats = [];
        this.artifactSlots = [];
        this.artifactSlotBase = 0;
        this.artifactSlotValue = 0;
        this.bonuses = [];
        this.ammo = [];
        this.upgradePrice = 0;
        this.repairPercent = 0;
        this.showCharts = false;
        this.showFlatnessChart = false;
        this.baseCurve = null;
        this.upgradedCurve = null;

        if (!this.catalog || !this.selected) {
            this.queueCharts();
            return;
        }

        const ids = this.selectedIds;
        this.tree = buildUpgradeTree(ids, this.installed, this.catalog, this.selected.price);
        this.upgradePrice = upgradeCost(ids, this.installed, this.catalog);
        this.repairPercent = this.repairPenalty(ids);

        const weapon = this.catalog.weapons.get(this.selected.uniqueName);
        if (weapon) {
            this.rebuildWeapon(weapon, ids);
            this.queueCharts();
            return;
        }

        this.rebuildArmor(ids);
        this.queueCharts();
    }

    private rebuildWeapon(weapon: NonNullable<ReturnType<HocUpgradeCatalog['weapons']['get']>>, ids: string[]): void {
        const catalog = this.catalog!;
        const relation = REPAIR_RELATION_MODIFIER[this.relation];
        const preview = simulateWeapon(weapon, this.selected!.weight, this.selected!.price, ids, this.installed, catalog, this.selectedAmmoName, relation);
        this.ammo = this.resolveAmmoItems(preview);

        if (!this.selectedAmmoName || !this.ammo.some((item) => item.uniqueName === this.selectedAmmoName)) {
            this.selectedAmmoName = this.ammo[0]?.uniqueName ?? null;
        }

        const base = simulateWeapon(weapon, this.selected!.weight, this.selected!.price, ids, new Set(), catalog, this.selectedAmmoName, relation);
        const upgraded = simulateWeapon(weapon, this.selected!.weight, this.selected!.price, ids, this.installed, catalog, this.selectedAmmoName, relation);

        const pricedBase = this.withShotPrice(base, this.ammoPrice(base));
        const pricedUp = this.withShotPrice(upgraded, this.ammoPrice(upgraded));
        this.stats = this.weaponRows(pricedBase, pricedUp);
        this.bonuses = weaponEffects(ids, this.installed, catalog);
        this.baseCurve = base;
        this.upgradedCurve = upgraded;
        this.showCharts = true;
        this.showFlatnessChart = base.flatness > 0;
    }

    private repairPenalty(ids: string[]): number {
        const percent = repairModifierSum(ids, this.installed, this.catalog!, this.selected!.price) * 100;
        return percent >= 10 ? Math.round(percent) : Math.round(percent * 10) / 10;
    }

    private rebuildArmor(ids: string[]): void {
        const catalog = this.catalog!;
        const armor = catalog.armors.get(this.selected!.uniqueName);
        this.bonuses = armorBonuses(ids, this.installed, catalog);

        if (!armor) {
            this.stats = [
                this.row('hoc-stat-weight', this.selected!.weight, this.selected!.weight, 'cop ui_wp_prop_weight', false, 'hoc-kg'),
            ];
            return;
        }

        const base = simulateArmor(armor, this.selected!.weight, ids, new Set(), catalog);
        const upgraded = simulateArmor(armor, this.selected!.weight, ids, this.installed, catalog);
        this.stats = this.armorRows(base, upgraded);
        if (armor.slot !== 'EInventoryEquipmentSlot::Head') {
            this.artifactSlots = artifactSlotViews(armor, ids, this.installed, catalog);
            this.artifactSlotBase = base.slots;
            this.artifactSlotValue = upgraded.slots;
        }
    }

    private armorRows(base: HocArmorNumbers, upgraded: HocArmorNumbers): StatRow[] {
        const rows: StatRow[] = [];
        const protect = (
            name: string,
            from: number,
            to: number,
            icon: string,
            unit?: string,
        ) => {
            if (from === 0 && to === 0) {
                return;
            }

            rows.push(this.row(name, from, to, icon, true, undefined, unit, false));
        };

        protect('armor_protectionPhysical', base.strike, upgraded.strike, 'cop ui_am_prop_damage');
        protect('armor_protectionThermal', base.burn, upgraded.burn, 'cop ui_am_prop_thermo', '%');
        protect('armor_protectionElectrical', base.shock, upgraded.shock, 'cop ui_am_prop_electro', '%');
        protect('armor_protectionChemical', base.chemical, upgraded.chemical, 'cop ui_am_prop_chem', '%');
        protect('armor_protectionRadiation', base.radiation, upgraded.radiation, 'cop ui_am_propery_09', '%');
        protect('armor_protectionPsi', base.psy, upgraded.psy, 'cop ui_am_propery_11', '%');

        if (base.durability !== 0 || upgraded.durability !== 0) {
            rows.push(this.row('armor_wearing', base.durability, upgraded.durability, 'cop ui_wp_prop_nadezhnost', true));
        }

        rows.push(this.row('hoc-stat-weight', base.weight, upgraded.weight, 'cop ui_wp_prop_weight', false, 'hoc-kg'));

        return rows;
    }

    private weaponRows(base: HocWeaponNumbers & { shotPrice: number }, upgraded: HocWeaponNumbers & { shotPrice: number }): StatRow[] {
        return [
            this.row('hoc-stat-damage', base.damage, upgraded.damage, 'cop ui_wp_prop_damage', true),
            this.row('hoc-stat-damage-sec', base.damagePerSecond, upgraded.damagePerSecond, 'cop ui_wp_prop_damage', true),
            this.row('hoc-stat-damage-mag', base.damagePerMagazine, upgraded.damagePerMagazine, 'cop ui_wp_prop_damage', true),
            this.row('hoc-stat-armor-piercing', base.armorPiercing, upgraded.armorPiercing, 'cop ui_am_prop_strike_damage', true),
            this.row('hoc-stat-rpm', base.rpm, upgraded.rpm, 'cop ui_wp_prop_skorostrelnost', true),
            this.row('shooting-resource', base.shots, upgraded.shots, 'cop ui_wp_prop_nadezhnost', true),
            this.row('dispersion', base.dispersion, upgraded.dispersion, 'cop ui_wp_prop_tochnost', false, undefined, '°', false),
            this.row('bullet-speed', base.bulletSpeed, upgraded.bulletSpeed, 'cop ui_wp_prop_nastilnost', true, 'speed-unit'),
            this.row('fire-distance', base.range, upgraded.range, 'cop ui_wp_prop_nastilnost', true, 'distance-unit'),
            this.row('hoc-stat-falloff', base.falloff, upgraded.falloff, 'cop ui_wp_prop_damage', true, undefined, '%', false),
            this.row('hoc-stat-flatness', base.flatness, upgraded.flatness, 'cop ui_wp_prop_nastilnost', true, 'distance-unit'),
            this.row('hoc-stat-magazine', base.magazine, upgraded.magazine, 'cop ui_wp_propery_07', true),
            this.row('hoc-stat-weight', base.weight, upgraded.weight, 'cop ui_wp_prop_weight', false, 'hoc-kg'),
            this.row('hoc-stat-aiming', base.aiming, upgraded.aiming, 'cop ui_wp_prop_tochnost', false, 'hoc-seconds'),
            this.row('hoc-stat-tactical-reload', base.tacticalReload, upgraded.tacticalReload, 'cop ui_wp_prop_ergonomics', false),
            this.row('hoc-stat-full-reload', base.fullReload, upgraded.fullReload, 'cop ui_wp_prop_ergonomics', false),
            this.row('hoc-stat-bleeding', base.bleeding, upgraded.bleeding, 'cop ui_am_prop_restore_bleeding', false, undefined, '%', false),
            this.row('hoc-shot-price', base.shotPrice, upgraded.shotPrice, 'cop ui_wp_prop_skorostrelnost', false, 'hoc-coupons'),
        ];
    }

    private withShotPrice(numbers: HocWeaponNumbers, ammoPrice: number): HocWeaponNumbers & { shotPrice: number } {
        const ammo = this.includeAmmoPrice ? ammoPrice : 0;
        return {
            ...numbers,
            shotPrice: Math.round((numbers.repairPerShot + ammo) * 100) / 100,
        };
    }

    private ammoPrice(numbers: HocWeaponNumbers): number {
        const match = numbers.ammo.find((ammo) => ammo.itemName === this.selectedAmmoName) ?? numbers.ammo[0];
        if (!match?.itemName) {
            return 0;
        }

        return this.ammoRoundPrice(this.items.find((item) => item.uniqueName === match.itemName) ?? null);
    }

    private resolveAmmoItems(numbers: HocWeaponNumbers): Item[] {
        const seen = new Set<string>();
        const items: Item[] = [];

        for (const ammo of numbers.ammo) {
            if (!ammo.itemName || seen.has(ammo.itemName)) {
                continue;
            }

            const item = this.items.find((candidate) => candidate.uniqueName === ammo.itemName);
            if (!item) {
                continue;
            }

            seen.add(ammo.itemName);
            items.push(item);
        }

        return items;
    }

    private row(
        name: string,
        base: number,
        value: number,
        icon: string,
        higherIsBetter: boolean,
        unitKey?: string,
        unit?: string,
        spaceBeforeUnit = true,
    ): StatRow {
        return { name, base, value, icon, unitKey, unit, spaceBeforeUnit, higherIsBetter };
    }

    private queueCharts(): void {
        setTimeout(() => this.drawCharts());
    }

    private drawCharts(): void {
        this.flatnessChart?.destroy();
        this.damageChart?.destroy();
        this.flatnessChart = undefined;
        this.damageChart = undefined;

        const base = this.baseCurve;
        const upgraded = this.upgradedCurve;
        const flatness = this.flatnessCanvas?.nativeElement;
        const damage = this.damageCanvas?.nativeElement;
        if (!base || !upgraded || !damage) {
            return;
        }

        if (flatness && base.flatness > 0) {
            const baseDrop = this.flatnessPoints(base.flatness, base.drop);
            const upgradedDrop = this.flatnessPoints(upgraded.flatness, upgraded.drop);
            this.flatnessChart = this.lineChart(flatness, baseDrop, upgradedDrop, Math.max(base.flatness, upgraded.flatness), this.translate.instant('distance-unit'));
        }

        const baseDamage = this.damagePoints(base);
        const upgradedDamage = this.damagePoints(upgraded);
        const end = Math.max(base.falloffStart + base.falloffSpan, upgraded.falloffStart + upgraded.falloffSpan);
        this.damageChart = this.lineChart(damage, baseDamage, upgradedDamage, end, this.translate.instant('hoc-stat-damage'));
    }

    /** Drop reaches `drop` meters at `length`. The curve is pinned to that point, not to muzzle velocity. */
    private flatnessPoints(length: number, drop: number): { x: number; y: number }[] {
        const steps = 20;
        const points: { x: number; y: number }[] = [];
        for (let i = 0; i <= steps; i++) {
            const x = length * i / steps;
            const t = x / length;
            points.push({ x: Math.round(x * 100) / 100, y: Math.round(-drop * t * t * 1000) / 1000 });
        }
        return points;
    }

    private damagePoints(numbers: HocWeaponNumbers): { x: number; y: number }[] {
        const floor = Math.round(numbers.damage * numbers.falloff) / 100;
        const end = Math.round((numbers.falloffStart + numbers.falloffSpan) * 100) / 100;
        const points = [{ x: 0, y: numbers.damage }];
        if (numbers.falloffStart > 0 && numbers.falloffStart < end) {
            points.push({ x: numbers.falloffStart, y: numbers.damage });
        }
        points.push({ x: end, y: floor });
        return points;
    }

    private lineChart(
        canvas: HTMLCanvasElement,
        base: { x: number; y: number }[],
        upgraded: { x: number; y: number }[],
        xMax: number,
        yTitle: string,
    ): Chart {
        const datasets = [{
            data: base,
            label: this.translate.instant('recoil-base'),
            backgroundColor: 'rgba(54, 162, 235, 0.2)',
            borderColor: 'rgb(54, 162, 235)',
            pointRadius: base.length > 4 ? 0 : 4,
            borderWidth: 2,
            tension: 0,
        }];

        if (upgraded.some((point, index) => point.x !== base[index]?.x || point.y !== base[index]?.y)) {
            datasets.push({
                data: upgraded,
                label: this.translate.instant('recoil-up'),
                backgroundColor: 'rgba(255, 99, 132, 0.2)',
                borderColor: 'rgb(255, 99, 132)',
                pointRadius: upgraded.length > 4 ? 0 : 4,
                borderWidth: 2,
                tension: 0,
            });
        }

        const axisColor = '#c8c8c8';
        const gridColor = 'rgba(255, 255, 255, 0.12)';
        return new Chart(canvas, {
            type: 'line',
            data: { datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                parsing: false,
                plugins: { legend: { labels: { color: axisColor } } },
                scales: {
                    x: {
                        type: 'linear',
                        min: 0,
                        max: xMax,
                        title: { display: true, text: this.translate.instant('distance-unit'), color: axisColor },
                        ticks: { color: axisColor },
                        grid: { color: gridColor },
                    },
                    y: {
                        beginAtZero: true,
                        title: { display: true, text: yTitle, color: axisColor },
                        ticks: { color: axisColor },
                        grid: { color: gridColor },
                    },
                },
            },
        });
    }
}
