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

/** Per-caliber ammo stats from upgrades.json ammo[]. Mods multiply the gun, except armor piercing, which is added. */
export interface HocAmmoProfile {
    uniqueName: string;
    caliber: string;
    type: string;
    armorPiercingMod?: number;
    coverPiercingMod?: number;
    armorDamageMod?: number;
    weaponExhaustionMod?: number;
    damageMod?: number;
    bleedingMod?: number;
    impulseToObjectsMod?: number;
    flatnessMod?: number;
    recoilMod?: number;
    dispersionMod?: number;
    aimDispersionMod?: number;
    offsetAimDispersionMod?: number;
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
    /** Upgrade uniqueNames this weapon can take. */
    upgradePrototypeSIDs?: string[];
}

export interface HocArmorProtection {
    strike?: number;
    radiation?: number;
    burn?: number;
    shock?: number;
    chemicalBurn?: number;
    psy?: number;
    fall?: number;
}

/** Base armor numbers from upgrades.json armors[]. */
export interface HocArmorStats {
    uniqueName: string;
    slot?: string;
    artifactSlots?: number;
    maxDurability?: number;
    increaseSpeedCoef?: number;
    noiseCoef?: number;
    blockHead?: boolean;
    preventFromLimping?: boolean;
    protection?: HocArmorProtection;
    effectPrototypeSIDs?: string[];
    upgradePrototypeSIDs?: string[];
}

export interface HocArmorNumbers {
    weight: number;
    durability: number;
    slots: number;
    strike: number;
    radiation: number;
    burn: number;
    shock: number;
    chemical: number;
    psy: number;
}

/** One cell of the five-slot artifact container. */
export interface HocArtifactSlotView {
    open: boolean;
    /** Lead lining: the slot blocks radiation from the artifact inside. */
    shielded: boolean;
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
    armors?: HocArmorStats[];
    upgrades: HocUpgrade[];
    effects: HocEffect[];
    ammo?: HocAmmoProfile[];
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
    exhaustionModifier: number;
    dispersionModifier: number;
    flatnessModifier: number;
    bleedingModifier: number;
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
