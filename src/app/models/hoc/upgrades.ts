export interface HocAtlas {
    file: string;
    width: number;
    height: number;
    tile: number;
}

export interface HocAmmo {
    type: string;
    projectile: string;
    speed: number;
    damageModifier?: number;
    armorPiercingModifier?: number;
}

/** Base weapon numbers from upgrades.json weapons[]. Missing numbers are 0. */
export interface HocWeaponStats {
    uniqueName: string;
    fireInterval?: number;
    aimingTime?: number;
    maxAmmo?: number;
    ammoCaliber?: string;
    tacticalReload?: number;
    fullReload?: number;
    durabilityDamagePerShot?: number;
    /** Hit points. A shot removes durabilityDamagePerShot. Absent on weapons that do not wear. */
    maxDurability?: number;
    armorDamage?: number;
    armorPiercing?: number;
    coverPiercing?: number;
    baseDamage?: number;
    baseBleeding?: number;
    chanceBleedingPerShot?: number;
    effectiveFireDistanceMin?: number;
    effectiveFireDistanceMax?: number;
    fireDistanceDropOff?: number;
    minBulletDistanceDamage?: number;
    minBulletDistanceArmorPiercing?: number;
    dispersionRadius?: number;
    distanceDropOffLength?: number;
    bulletDropLength?: number;
    bulletDropHeight?: number;
    fireDistanceRecoilMin?: number;
    fireDistanceRecoilMax?: number;
    fireDistanceDispersion?: number;
    ammo?: HocAmmo[];
}

export interface HocUpgrade {
    uniqueName: string;
    localeName: string;
    description: string;
    baseCost?: number;
    horizontalPosition?: number;
    verticalPosition?: string;
    upgradeTargetPart?: string;
    width?: number;
    height?: number;
    gridX?: number;
    gridY?: number;
    atlas?: number;
    imageWidth?: number;
    imageHeight?: number;
    imageGridX?: number;
    imageGridY?: number;
    imageAtlas?: number;
    effectPrototypeSIDs?: string[];
    requiredUpgradePrototypeSIDs?: string[];
    blockingUpgradePrototypeSIDs?: string[];
    connectionLines?: string[];
    repairCostModifier?: number;
    isModification?: boolean;
}

export interface HocEffect {
    uniqueName: string;
    type: string;
    valueMin?: string;
    valueMax?: string;
    localizationSID?: string;
    text?: string;
    positive?: string;
    showUpgradeEffect?: boolean;
    showUpgradeEffectValue?: boolean;
    ammo?: HocAmmo[];
}

export interface HocUpgradesFile {
    weapons: HocWeaponStats[];
    upgrades: HocUpgrade[];
    effects: HocEffect[];
    atlases: HocAtlas[];
    images: HocAtlas[];
}

export interface HocSprite {
    file: string;
    x: number;
    y: number;
    width: number;
    height: number;
    atlasWidth: number;
    atlasHeight: number;
}

export type HocUpgradeLine = 'none' | 'top' | 'down' | 'middle' | 'both';
export type HocUpgradeSlot = 'top' | 'down' | 'center';
export type HocEffectTone = 'good' | 'bad' | 'neutral';

export interface HocEffectView {
    label: string;
    value: string;
    tone: HocEffectTone;
}

export interface HocUpgradeNodeView {
    id: string;
    name: string;
    description: string;
    image: HocSprite | null;
    icon: HocSprite | null;
    effects: HocEffectView[];
    installed: boolean;
    locked: boolean;
    blocked: boolean;
    line: HocUpgradeLine;
    modification: boolean;
    cost: number;
    repair: number;
}

export interface HocUpgradeColumnView {
    index: number;
    top: HocUpgradeNodeView[];
    down: HocUpgradeNodeView[];
    center: HocUpgradeNodeView[];
}

export interface HocUpgradePartView {
    part: string;
    hasDown: boolean;
    columns: HocUpgradeColumnView[];
    /** Attachments, after the branch, in the weapon's upgrade list order. */
    modifications: HocUpgradeNodeView[];
}

export interface HocBonusView {
    key: string;
    value: string;
    tone: HocEffectTone;
}

export interface HocResolvedAmmo {
    type: string;
    projectile: string;
    speed: number;
    itemName: string | null;
    damageModifier: number;
    armorPiercingModifier: number;
}

export interface HocWeaponNumbers {
    damage: number;
    damagePerSecond: number;
    damagePerMagazine: number;
    armorPiercing: number;
    rpm: number;
    shots: number;
    dispersion: number;
    bulletSpeed: number;
    range: number;
    falloff: number;
    /** Meters of full damage. Past this, damage falls over falloffSpan. */
    falloffStart: number;
    /** Meters of the linear damage falloff. Damage is stable at falloffStart + falloffSpan. */
    falloffSpan: number;
    flatness: number;
    /** Meters the bullet has dropped at the flatness distance. */
    drop: number;
    magazine: number;
    weight: number;
    aiming: number;
    tacticalReload: number;
    fullReload: number;
    bleeding: number;
    repairPerShot: number;
    ammo: HocResolvedAmmo[];
}
