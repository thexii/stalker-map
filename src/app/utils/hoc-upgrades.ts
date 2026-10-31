import { Item } from '../models/item.model';
import {
    HocAmmo,
    HocAmmoProfile,
    HocArmorNumbers,
    HocArmorStats,
    HocArtifactSlotView,
    HocAtlas,
    HocBonusView,
    HocEffect,
    HocEffectTone,
    HocEffectView,
    HocResolvedAmmo,
    HocSprite,
    HocUpgrade,
    HocUpgradeColumnView,
    HocUpgradeLine,
    HocUpgradeNodeView,
    HocUpgradePartView,
    HocUpgradeSlot,
    HocUpgradesFile,
    HocWeaponNumbers,
    HocWeaponStats,
} from '../models/hoc/upgrades';

/**
 * Repair from a given condition:
 * stock price × this × (1 − condition) × (1 + sum of installed upgrade shares).
 * An upgrade's share is its price times repairCostModifier (usually 0.2, a fifth of
 * what the technician charges) divided by the gun's stock price. It is not 20% of the bill.
 */
const REPAIR_PRICE_FACTOR = 0.7;

/** Technician price is baseCost × 1.25, and repairCostModifier 0.2 of that is a quarter of baseCost. */
const UPGRADE_REPAIR_PRICE_SHARE = 0.25;

/** Every suit has five artifact cells. Unused ones stay closed. */
const ARTIFACT_SLOT_COUNT = 5;

const WEAPON_STAT_EFFECTS = new Set([
    'EEffectType::BulletSpeedSlowdown',
    'EEffectType::ArmorPiercing',
    'EEffectType::CoverPiercing',
    'EEffectType::WeaponItemWeight',
    'EEffectType::AimingTime',
    'EEffectType::Dispersion',
    'EEffectType::EffectiveFireDistance',
    'EEffectType::MinBulletDistanceDamage',
    'EEffectType::DurabilityDamagePerShot',
    'EEffectType::MaxDurability',
    'EEffectType::BaseDamage',
    'EEffectType::BulletDropLength',
    'EEffectType::ChangeAmmoTypes',
]);

const ARMOR_STAT_EFFECTS = new Set([
    'EEffectType::ArmorItemWeight',
    'EEffectType::WeaponItemWeight',
    'EEffectType::ArtifactSlots',
    'EEffectType::MaxDurability',
    'EEffectType::ProtectionStrike',
    'EEffectType::ProtectionBurn',
    'EEffectType::ProtectionChemical',
    'EEffectType::ProtectionShock',
    'EEffectType::ProtectionRadiation',
    'EEffectType::ProtectionPSY',
]);

const ARMOR_PROTECTION_EFFECTS: Record<string, 'strike' | 'radiation' | 'burn' | 'shock' | 'chemical' | 'psy'> = {
    'EEffectType::ProtectionStrike': 'strike',
    'EEffectType::ProtectionRadiation': 'radiation',
    'EEffectType::ProtectionBurn': 'burn',
    'EEffectType::ProtectionShock': 'shock',
    'EEffectType::ProtectionChemical': 'chemical',
    'EEffectType::ProtectionPSY': 'psy',
};

const AMMO_SUFFIX: Record<string, string> = {
    Default: 'D',
    ArmorPiercing: 'A',
    Expanding: 'E',
    Supersonic: 'S',
};

export interface ParsedEffectValue {
    kind: 'percent' | 'absolute';
    value: number;
}

export class HocUpgradeCatalog {
    readonly weapons = new Map<string, HocWeaponStats>();
    readonly armors = new Map<string, HocArmorStats>();
    readonly upgrades = new Map<string, HocUpgrade>();
    readonly effects = new Map<string, HocEffect>();
    readonly ammo = new Map<string, HocAmmoProfile>();

    constructor(
        readonly atlases: HocAtlas[],
        readonly images: HocAtlas[],
    ) { }

    static fromFile(file: HocUpgradesFile): HocUpgradeCatalog {
        const catalog = new HocUpgradeCatalog(file.atlases ?? [], file.images ?? []);

        for (const weapon of file.weapons ?? []) {
            catalog.weapons.set(weapon.uniqueName, weapon);
        }

        for (const armor of file.armors ?? []) {
            catalog.armors.set(armor.uniqueName, armor);
        }

        for (const upgrade of file.upgrades ?? []) {
            catalog.upgrades.set(upgrade.uniqueName, upgrade);
        }

        for (const effect of file.effects ?? []) {
            catalog.effects.set(effect.uniqueName, effect);
        }

        for (const ammo of file.ammo ?? []) {
            catalog.ammo.set(ammo.uniqueName, ammo);
        }

        return catalog;
    }
}

export function parseEffectValue(raw: string | undefined): ParsedEffectValue | null {
    if (!raw) {
        return null;
    }

    const text = raw.trim().replace(/f$/i, '').trim();
    if (!text) {
        return null;
    }

    if (text.endsWith('%')) {
        const value = Number(text.slice(0, -1));
        return Number.isFinite(value) ? { kind: 'percent', value } : null;
    }

    const value = Number(text);
    return Number.isFinite(value) ? { kind: 'absolute', value } : null;
}

export function upgradeIdsForItem(item: Item, catalog: HocUpgradeCatalog): string[] {
    const listed = catalog.weapons.get(item.uniqueName)?.upgradePrototypeSIDs
        ?? catalog.armors.get(item.uniqueName)?.upgradePrototypeSIDs
        ?? [];

    return listed.filter((id) => catalog.upgrades.has(id));
}

export function itemHasUpgrades(item: Item, catalog: HocUpgradeCatalog): boolean {
    return upgradeIdsForItem(item, catalog).length > 0;
}

export function toggleUpgrade(id: string, installed: Set<string>, catalog: HocUpgradeCatalog): void {
    const upgrade = catalog.upgrades.get(id);
    if (!upgrade) {
        return;
    }

    if (installed.has(id)) {
        installed.delete(id);
        pruneInstalled(installed, catalog);
        return;
    }

    // Several parents mean "any of these", because a later node lists both sides of a fork.
    const required = upgrade.requiredUpgradePrototypeSIDs ?? [];
    if (required.length > 0 && !required.some((parent) => installed.has(parent))) {
        return;
    }

    for (const conflict of conflictingUpgrades(upgrade, installed, catalog)) {
        installed.delete(conflict);
    }

    installed.add(id);
    pruneInstalled(installed, catalog);
}

export function buildUpgradeTree(
    ids: string[],
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
    price = 0,
): HocUpgradePartView[] {
    const parts = new Map<string, HocUpgrade[]>();
    const partOrder: string[] = [];

    for (const id of ids) {
        const upgrade = catalog.upgrades.get(id);
        if (!upgrade) {
            continue;
        }

        const part = enumName(upgrade.upgradeTargetPart) || 'Body';
        if (!parts.has(part)) {
            parts.set(part, []);
            partOrder.push(part);
        }

        parts.get(part)!.push(upgrade);
    }

    return partOrder.map((part) => buildPart(part, parts.get(part) ?? [], installed, catalog, price));
}

export function weaponEffects(
    ids: string[],
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
): HocBonusView[] {
    return collectBonuses(installedEffects(ids, installed, catalog), WEAPON_STAT_EFFECTS);
}

export function armorBonuses(
    ids: string[],
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
): HocBonusView[] {
    return collectBonuses(installedEffects(ids, installed, catalog), ARMOR_STAT_EFFECTS);
}

export function armorWeight(
    baseWeight: number,
    ids: string[],
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
): number {
    let weight = baseWeight;

    for (const effect of installedEffects(ids, installed, catalog)) {
        if (effect.type === 'EEffectType::ArmorItemWeight') {
            const parsed = parseEffectValue(effect.valueMin);
            if (parsed?.kind === 'absolute') {
                weight += parsed.value;
            } else if (parsed?.kind === 'percent') {
                weight *= 1 + parsed.value / 100;
            }
        } else if (effect.type === 'EEffectType::WeaponItemWeight') {
            weight *= percentFactor(effect.valueMin);
        }
    }

    return round(weight, 2);
}

export function armorSlots(
    ids: string[],
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
    base = 0,
): number {
    let slots = base;

    for (const effect of installedEffects(ids, installed, catalog)) {
        if (effect.type !== 'EEffectType::ArtifactSlots') {
            continue;
        }

        const parsed = parseEffectValue(effect.valueMin);
        if (parsed?.kind === 'absolute') {
            slots += parsed.value;
        }
    }

    return round(slots, 2);
}

/** Five cells: open for the suit's slot count, thick border where radiation is blocked. */
export function artifactSlotViews(
    armor: HocArmorStats,
    ids: string[],
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
): HocArtifactSlotView[] {
    const openCount = Math.min(
        ARTIFACT_SLOT_COUNT,
        Math.max(0, Math.round(armorSlots(ids, installed, catalog, num(armor.artifactSlots)))),
    );
    const shielded = new Set<number>();
    const innate = (armor.effectPrototypeSIDs ?? [])
        .map((id) => catalog.effects.get(id))
        .filter((effect): effect is HocEffect => !!effect);

    for (const effect of [...innate, ...installedEffects(ids, installed, catalog)]) {
        if (effect.type !== 'EEffectType::ArtifactSlotBlock') {
            continue;
        }

        const match = /Slot(\d+)$/.exec(effect.uniqueName);
        const index = match ? Number(match[1]) - 1 : -1;
        if (index >= 0 && index < ARTIFACT_SLOT_COUNT) {
            shielded.add(index);
        }
    }

    return Array.from({ length: ARTIFACT_SLOT_COUNT }, (_, index) => ({
        open: index < openCount,
        shielded: shielded.has(index),
    }));
}

/** Base armor numbers with installed upgrade percents applied on top. */
export function simulateArmor(
    armor: HocArmorStats,
    weight: number,
    ids: string[],
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
): HocArmorNumbers {
    const factors = { strike: 1, radiation: 1, burn: 1, shock: 1, chemical: 1, psy: 1 };
    let durabilityFactor = 1;
    const protection = armor.protection ?? {};

    for (const effect of installedEffects(ids, installed, catalog)) {
        const protectionKey = ARMOR_PROTECTION_EFFECTS[effect.type];
        if (protectionKey) {
            factors[protectionKey] *= percentFactor(effect.valueMin);
        } else if (effect.type === 'EEffectType::MaxDurability') {
            durabilityFactor *= percentFactor(effect.valueMin);
        }
    }

    return {
        weight: armorWeight(weight, ids, installed, catalog),
        durability: Math.round(num(armor.maxDurability) * durabilityFactor),
        slots: armorSlots(ids, installed, catalog, num(armor.artifactSlots)),
        strike: round(num(protection.strike) * factors.strike, 2),
        radiation: round(num(protection.radiation) * factors.radiation, 1),
        burn: round(num(protection.burn) * factors.burn, 1),
        shock: round(num(protection.shock) * factors.shock, 1),
        chemical: round(num(protection.chemicalBurn) * factors.chemical, 1),
        psy: round(num(protection.psy) * factors.psy, 1),
    };
}

export function upgradeCost(ids: string[], installed: ReadonlySet<string>, catalog: HocUpgradeCatalog): number {
    let cost = 0;

    for (const id of ids) {
        if (!installed.has(id)) {
            continue;
        }

        cost += catalog.upgrades.get(id)?.baseCost ?? 0;
    }

    return cost;
}

/** Fraction of the stock price that one upgrade adds to the repair bill. */
export function upgradeRepairShare(upgrade: HocUpgrade, stockPrice: number): number {
    if (stockPrice <= 0 || !upgrade.repairCostModifier) {
        return 0;
    }

    return (upgrade.baseCost ?? 0) * UPGRADE_REPAIR_PRICE_SHARE / stockPrice;
}

/** Sum of upgradeRepairShare for the installed upgrades. */
export function repairModifierSum(
    ids: string[],
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
    stockPrice: number,
): number {
    let sum = 0;

    for (const id of ids) {
        if (!installed.has(id)) {
            continue;
        }

        const upgrade = catalog.upgrades.get(id);
        if (upgrade) {
            sum += upgradeRepairShare(upgrade, stockPrice);
        }
    }

    return sum;
}

/** Coupons to restore a gun. Condition 1 is pristine, 0 is broken. Relation multiplies the bill. */
export function repairPrice(stockPrice: number, condition: number, modifierSum = 0, relationModifier = 1): number {
    const missing = Math.min(1, Math.max(0, 1 - condition));
    return stockPrice * REPAIR_PRICE_FACTOR * missing * (1 + modifierSum) * relationModifier;
}

/** ReputationRepairCostModifiers from the technician repair config. */
export const REPAIR_RELATIONS = ['enemy', 'disaffection', 'neutral', 'friend'] as const;
export type RepairRelation = (typeof REPAIR_RELATIONS)[number];
export const REPAIR_RELATION_MODIFIER: Record<RepairRelation, number> = {
    enemy: 2,
    disaffection: 1.5,
    neutral: 1,
    friend: 0.75,
};

export function simulateWeapon(
    weapon: HocWeaponStats,
    weight: number,
    price: number,
    ids: string[],
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
    selectedAmmoItem: string | null = null,
    relationModifier = 1,
): HocWeaponNumbers {
    let damageFactor = 1;
    let armorPiercingFactor = 1;
    let weightFactor = 1;
    let aimingFactor = 1;
    let dispersionFactor = 1;
    let distanceFactor = 1;
    let minDamageFactor = 1;
    let durabilityFactor = 1;
    let poolFactor = 1;
    let dropLengthFactor = 1;
    let speedFactor = 1;
    let ammo = (weapon.ammo ?? []).map((entry) => ({ ...entry }));

    for (const effect of installedEffects(ids, installed, catalog)) {
        switch (effect.type) {
            case 'EEffectType::BaseDamage':
                damageFactor *= percentFactor(effect.valueMin);
                break;
            case 'EEffectType::ArmorPiercing':
                armorPiercingFactor *= percentFactor(effect.valueMin);
                break;
            case 'EEffectType::WeaponItemWeight':
                weightFactor *= percentFactor(effect.valueMin);
                break;
            case 'EEffectType::AimingTime':
                aimingFactor *= percentFactor(effect.valueMin);
                break;
            case 'EEffectType::Dispersion':
                dispersionFactor *= percentFactor(effect.valueMin);
                break;
            case 'EEffectType::EffectiveFireDistance':
                distanceFactor *= percentFactor(effect.valueMin);
                break;
            case 'EEffectType::MinBulletDistanceDamage':
                minDamageFactor *= percentFactor(effect.valueMin);
                break;
            case 'EEffectType::DurabilityDamagePerShot':
                durabilityFactor *= percentFactor(effect.valueMin);
                break;
            case 'EEffectType::MaxDurability':
                poolFactor *= percentFactor(effect.valueMin);
                break;
            case 'EEffectType::BulletDropLength':
                dropLengthFactor *= percentFactor(effect.valueMin);
                break;
            case 'EEffectType::BulletSpeedSlowdown':
                speedFactor *= slowdownFactor(effect.valueMin);
                break;
            case 'EEffectType::ChangeAmmoTypes':
                if (effect.ammo && effect.ammo.length > 0) {
                    ammo = effect.ammo.map((entry) => ({ ...entry }));
                }
                break;
            default:
                break;
        }
    }

    const fireInterval = num(weapon.fireInterval);
    const rpm = fireInterval > 0 ? 60 / fireInterval : 0;
    const magazine = num(weapon.maxAmmo);
    const shotsPerSecond = magazine > 0 ? Math.min(rpm / 60, magazine) : rpm / 60;
    const resolvedAmmo = ammo.map((entry) => resolveAmmo(entry, speedFactor, catalog));
    const selected = resolvedAmmo.find((entry) => entry.itemName === selectedAmmoItem) ?? resolvedAmmo[0];
    const durabilityDamage = num(weapon.durabilityDamagePerShot) * durabilityFactor * (selected?.exhaustionModifier ?? 1);
    const pool = num(weapon.maxDurability) * poolFactor;
    const wearPerShot = pool > 0 ? durabilityDamage / pool : 0;
    const fullRepair = repairPrice(price, 0, repairModifierSum(ids, installed, catalog, price), relationModifier);
    const damage = num(weapon.baseDamage) * damageFactor * (selected?.damageModifier ?? 1);

    return {
        damage: round(damage, 2),
        damagePerSecond: Math.round(shotsPerSecond * damage),
        damagePerMagazine: Math.round(magazine * damage),
        armorPiercing: round(num(weapon.armorPiercing) * armorPiercingFactor + (selected?.armorPiercingModifier ?? 0), 2),
        rpm: Math.round(rpm),
        shots: durabilityDamage > 0 ? Math.floor(pool / durabilityDamage) : 0,
        dispersion: round(num(weapon.dispersionRadius) * dispersionFactor * (selected?.dispersionModifier ?? 1) / 100, 2),
        bulletSpeed: round((selected?.speed ?? 0) / 100, 1),
        range: round(num(weapon.effectiveFireDistanceMax) * distanceFactor / 100, 2),
        falloff: round(num(weapon.minBulletDistanceDamage) * minDamageFactor * 100, 1),
        falloffStart: round(num(weapon.fireDistanceDropOff) / 100, 2),
        falloffSpan: round(num(weapon.distanceDropOffLength) / 100, 2),
        flatness: round(num(weapon.bulletDropLength) * dropLengthFactor * (selected?.flatnessModifier ?? 1) / 100, 2),
        drop: round(num(weapon.bulletDropHeight) / 100, 2),
        magazine,
        weight: round(weight * weightFactor, 2),
        aiming: round(num(weapon.aimingTime) * aimingFactor, 2),
        tacticalReload: round(num(weapon.tacticalReload, 1), 2),
        fullReload: round(num(weapon.fullReload, 1), 2),
        bleeding: round(num(weapon.chanceBleedingPerShot) * (selected?.bleedingModifier ?? 1), 1),
        repairPerShot: round(fullRepair * wearPerShot, 2),
        ammo: resolvedAmmo,
    };
}

export function ammoItemName(ammo: HocAmmo): string | null {
    const projectile = ammo.projectile ?? '';
    if (!projectile.startsWith('P')) {
        return null;
    }

    const kind = enumName(ammo.type);
    const suffix = AMMO_SUFFIX[kind];
    if (!suffix) {
        return null;
    }

    let caliber = `A${projectile.slice(1)}`;
    if (caliber.endsWith('F')) {
        caliber = caliber.slice(0, -1);
    }

    return `${caliber}${suffix}`;
}

function buildPart(
    part: string,
    upgrades: HocUpgrade[],
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
    price: number,
): HocUpgradePartView {
    const branch = upgrades.filter((upgrade) => upgrade.isModification !== true);
    const byColumn = new Map<number, HocUpgrade[]>();
    for (const upgrade of branch) {
        const index = upgrade.horizontalPosition ?? 0;
        const column = byColumn.get(index) ?? [];
        column.push(upgrade);
        byColumn.set(index, column);
    }

    const maxColumn = branch.reduce((max, upgrade) => Math.max(max, upgrade.horizontalPosition ?? 0), -1);
    const columns: HocUpgradeColumnView[] = [];

    for (let index = 0; index <= maxColumn; index++) {
        columns.push({ index, top: [], down: [], center: [] });
    }

    for (const upgrade of branch) {
        const index = upgrade.horizontalPosition ?? 0;
        const column = columns[index];
        column[branchSlot(upgrade, index, byColumn)].push(toNode(upgrade, installed, catalog, price));
    }

    const modifications = upgrades
        .filter((upgrade) => upgrade.isModification === true)
        .map((upgrade) => toNode(upgrade, installed, catalog, price));

    return {
        part,
        hasDown: columns.some((column) => column.down.length > 0),
        columns,
        modifications,
    };
}

/** A lone upgrade sits between the rows when it leads into a fork, or when either side of the previous fork unlocks it. */
function branchSlot(upgrade: HocUpgrade, index: number, byColumn: Map<number, HocUpgrade[]>): HocUpgradeSlot {
    const column = byColumn.get(index) ?? [];
    if (column.length !== 1) {
        return slotOf(upgrade);
    }

    if (isFork(byColumn.get(index + 1)) || joinsFork(upgrade, byColumn.get(index - 1))) {
        return 'center';
    }

    return slotOf(upgrade);
}

function isFork(column: HocUpgrade[] | undefined): boolean {
    return !!column && column.some((item) => slotOf(item) === 'top') && column.some((item) => slotOf(item) === 'down');
}

/** Parents listed together mean any of them. Both sides of the fork count as one choice. */
function joinsFork(upgrade: HocUpgrade, previous: HocUpgrade[] | undefined): boolean {
    if (!isFork(previous)) {
        return false;
    }

    const required = new Set(upgrade.requiredUpgradePrototypeSIDs ?? []);
    const needsTop = previous!.some((item) => slotOf(item) === 'top' && required.has(item.uniqueName));
    const needsDown = previous!.some((item) => slotOf(item) === 'down' && required.has(item.uniqueName));
    return needsTop && needsDown;
}

function toNode(
    upgrade: HocUpgrade,
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
    price: number,
): HocUpgradeNodeView {
    const required = upgrade.requiredUpgradePrototypeSIDs ?? [];
    const requirementsMet = required.length === 0 || required.some((id) => installed.has(id));
    const isInstalled = installed.has(upgrade.uniqueName);
    const blocked = !isInstalled && requirementsMet && conflictingUpgrades(upgrade, installed, catalog).length > 0;

    return {
        id: upgrade.uniqueName,
        name: upgrade.localeName,
        description: upgrade.description,
        image: imageSprite(upgrade, catalog),
        icon: iconSprite(upgrade, catalog),
        effects: (upgrade.effectPrototypeSIDs ?? [])
            .map((id) => catalog.effects.get(id))
            .filter((effect): effect is HocEffect => !!effect && effect.showUpgradeEffect === true)
            .map((effect) => toEffectView(effect)),
        installed: isInstalled,
        locked: !isInstalled && !requirementsMet,
        blocked,
        line: lineOf(upgrade.connectionLines),
        modification: upgrade.isModification === true,
        cost: upgrade.baseCost ?? 0,
        repair: upgradeRepairShare(upgrade, price),
    };
}

function toEffectView(effect: HocEffect): HocEffectView {
    const parsed = parseEffectValue(effect.valueMin);
    const showValue = effect.showUpgradeEffectValue === true && parsed != null && parsed.value !== 0;

    return {
        label: effectLabel(effect),
        value: showValue ? displayValue(effect.valueMin) : '',
        tone: toneOf(effect.positive),
    };
}

function collectBonuses(effects: HocEffect[], hiddenTypes: Set<string>): HocBonusView[] {
    const groups = new Map<string, { sum: number; percent: boolean; hasValue: boolean; tones: Set<HocEffectTone> }>();
    const order: string[] = [];

    for (const effect of effects) {
        if (effect.showUpgradeEffect !== true || hiddenTypes.has(effect.type)) {
            continue;
        }

        const label = effectLabel(effect);
        if (!label) {
            continue;
        }

        if (!groups.has(label)) {
            groups.set(label, { sum: 0, percent: false, hasValue: false, tones: new Set() });
            order.push(label);
        }

        const group = groups.get(label)!;
        group.tones.add(toneOf(effect.positive));

        if (effect.showUpgradeEffectValue !== true) {
            continue;
        }

        const parsed = parseEffectValue(effect.valueMin);
        if (!parsed || parsed.value === 0) {
            continue;
        }

        group.hasValue = true;
        group.percent = group.percent || parsed.kind === 'percent';
        group.sum += parsed.value;
    }

    return order.map((key) => {
        const group = groups.get(key)!;
        const tones = [...group.tones];

        return {
            key,
            value: group.hasValue ? formatSum(group.sum, group.percent) : '',
            tone: tones.length === 1 ? tones[0] : 'neutral',
        };
    });
}

function installedEffects(
    ids: string[],
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
): HocEffect[] {
    const effects: HocEffect[] = [];

    for (const id of ids) {
        if (!installed.has(id)) {
            continue;
        }

        for (const effectId of catalog.upgrades.get(id)?.effectPrototypeSIDs ?? []) {
            const effect = catalog.effects.get(effectId);
            if (effect) {
                effects.push(effect);
            }
        }
    }

    return effects;
}

function conflictingUpgrades(
    upgrade: HocUpgrade,
    installed: ReadonlySet<string>,
    catalog: HocUpgradeCatalog,
): string[] {
    const conflicts = new Set<string>();

    for (const id of upgrade.blockingUpgradePrototypeSIDs ?? []) {
        if (installed.has(id)) {
            conflicts.add(id);
        }
    }

    for (const id of installed) {
        const other = catalog.upgrades.get(id);
        if (other?.blockingUpgradePrototypeSIDs?.includes(upgrade.uniqueName)) {
            conflicts.add(id);
        }
    }

    return [...conflicts];
}

function pruneInstalled(installed: Set<string>, catalog: HocUpgradeCatalog): void {
    let changed = true;

    while (changed) {
        changed = false;

        for (const id of [...installed]) {
            const required = catalog.upgrades.get(id)?.requiredUpgradePrototypeSIDs ?? [];
            if (required.length > 0 && !required.some((parent) => installed.has(parent))) {
                installed.delete(id);
                changed = true;
            }
        }
    }
}

function resolveAmmo(ammo: HocAmmo, speedFactor: number, catalog: HocUpgradeCatalog): HocResolvedAmmo {
    const itemName = ammoItemName(ammo);
    const profile = itemName ? catalog.ammo.get(itemName) : undefined;

    return {
        type: ammo.type,
        projectile: ammo.projectile,
        speed: num(ammo.speed) * speedFactor,
        itemName,
        damageModifier: profile?.damageMod ?? ammo.damageModifier ?? 1,
        armorPiercingModifier: profile?.armorPiercingMod ?? ammo.armorPiercingModifier ?? 0,
        exhaustionModifier: profile?.weaponExhaustionMod ?? 1,
        dispersionModifier: profile?.dispersionMod ?? 1,
        flatnessModifier: profile?.flatnessMod ?? 1,
        bleedingModifier: profile?.bleedingMod ?? 1,
    };
}

function imageSprite(upgrade: HocUpgrade, catalog: HocUpgradeCatalog): HocSprite | null {
    if (upgrade.imageWidth == null || upgrade.imageHeight == null) {
        return null;
    }

    return spriteFromAtlas(
        catalog.images[upgrade.imageAtlas ?? 0],
        upgrade.imageGridX ?? 0,
        upgrade.imageGridY ?? 0,
        upgrade.imageWidth,
        upgrade.imageHeight,
        false,
    );
}

function iconSprite(upgrade: HocUpgrade, catalog: HocUpgradeCatalog): HocSprite | null {
    if (upgrade.width == null || upgrade.height == null) {
        return null;
    }

    const atlas = catalog.atlases[upgrade.atlas ?? 0];
    const tile = atlas?.tile || 130;

    return spriteFromAtlas(
        atlas,
        (upgrade.gridX ?? 0) * tile,
        (upgrade.gridY ?? 0) * tile,
        upgrade.width * tile,
        upgrade.height * tile,
        true,
    );
}

function spriteFromAtlas(
    atlas: HocAtlas | undefined,
    x: number,
    y: number,
    width: number,
    height: number,
    cells: boolean,
): HocSprite | null {
    if (!atlas?.file || width <= 0 || height <= 0) {
        return null;
    }

    const tile = atlas.tile || (cells ? 130 : 1);

    return {
        file: atlas.file,
        x,
        y,
        width,
        height,
        atlasWidth: atlas.width * tile,
        atlasHeight: atlas.height * tile,
    };
}

function slotOf(upgrade: HocUpgrade): HocUpgradeSlot {
    const name = enumName(upgrade.verticalPosition).toLowerCase();
    if (name === 'down') {
        return 'down';
    }

    if (name === 'top') {
        return 'top';
    }

    return 'center';
}

function lineOf(lines: string[] | undefined): HocUpgradeLine {
    const names = new Set((lines ?? []).map((line) => enumName(line).toLowerCase()));
    const hasTop = names.has('top');
    const hasDown = names.has('down');

    if (hasTop && hasDown) {
        return 'both';
    }

    if (names.has('middle')) {
        return 'middle';
    }

    if (hasDown) {
        return 'down';
    }

    if (hasTop) {
        return 'top';
    }

    return 'none';
}

function effectLabel(effect: HocEffect): string {
    const sid = effect.localizationSID ?? '';
    if (sid && sid !== 'Empty') {
        return sid;
    }

    return '';
}

function toneOf(positive: string | undefined): HocEffectTone {
    const name = enumName(positive);
    if (name === 'Positive') {
        return 'good';
    }

    if (name === 'Negative') {
        return 'bad';
    }

    return 'neutral';
}

function displayValue(raw: string | undefined): string {
    if (!raw) {
        return '';
    }

    return raw.trim().replace(/f$/i, '');
}

function formatSum(sum: number, percent: boolean): string {
    const rounded = round(sum, 2);
    if (rounded === 0) {
        return '';
    }

    const sign = rounded > 0 ? '+' : '';
    return percent ? `${sign}${rounded}%` : `${sign}${rounded}`;
}

function percentFactor(raw: string | undefined): number {
    const parsed = parseEffectValue(raw);
    if (!parsed || parsed.kind !== 'percent') {
        return 1;
    }

    return 1 + parsed.value / 100;
}

/** BulletSpeedSlowdown -20% is a faster bullet: the value reduces slowdown. */
function slowdownFactor(raw: string | undefined): number {
    const parsed = parseEffectValue(raw);
    if (!parsed || parsed.kind !== 'percent') {
        return 1;
    }

    return 1 - parsed.value / 100;
}

function enumName(value: string | undefined): string {
    if (!value) {
        return '';
    }

    const separator = value.lastIndexOf('::');
    return separator >= 0 ? value.slice(separator + 2) : value;
}

function num(value: number | undefined, fallback = 0): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function round(value: number, digits: number): number {
    const scale = 10 ** digits;
    return Math.round(value * scale) / scale;
}
