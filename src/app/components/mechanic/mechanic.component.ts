import { MapService } from './../../services/map.service';
import { Component, Input } from '@angular/core';
import { Mechanic, MechanicDiscount, MechanicWeaponDamage } from '../../models/mechanic.model';
import { asUpgradable, asWeapon, isOutfit, isWeapon, Item, Outfit, UpgradableItem, Weapon } from '../../models/item.model';
import { RankSetting } from '../../models/rank-settings.model';
import { RelationType } from '../../models/gamedata/map-config';
import { CharacterProfile } from '../../models/character-profile.model';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { StalkerProfileComponent } from "../stalker-profile/stalker-profile.component";
import { CommonModule, NgStyle } from '@angular/common';
import { ItemUpgrade, Upgrade, UpgradeProperty, UpgradeSection, UpgradeSelectedEventModel } from '../../models/upgrades/upgrades';
import { TooltipDirective } from '../tooltips/tooltip.directive';
import { ItemTooltipComponent } from '../tooltips/item-tooltip/item-tooltip.component';
import Chart, { BubbleDataPoint } from 'chart.js/auto';
import { ItemPropertyComponent } from './item-property-bar/item-property.component';
import { ItemPropertyNumberComponent } from './item-property-number/item-property-number.component';
import { ItemUpgradesComponent } from './item-upgrades/item-upgrades.component';
import { CompareService } from '../../services/compare.service';
import { Game } from '../../models/game.model';
import { ShareLinkService } from '../../services/share-link.service';
import { FactorSelector, MechanicDiscountSelectorConfig } from '../../models/mechanic-discount-selector.model';
import { matchCondlist } from '../../utils/condlist';
import { buildFactorSelectors, collectWorldTokens } from '../../utils/factor-selector';

@Component({
    selector: 'app-mechanic',
    standalone: true,
    imports: [TranslatePipe, StalkerProfileComponent, NgStyle, TooltipDirective, ItemPropertyComponent, ItemPropertyNumberComponent, ItemUpgradesComponent, CommonModule],
    templateUrl: './mechanic.component.html',
    styleUrl: './mechanic.component.scss'
})
export class MechanicComponent {
    @Input() public mechanic: Mechanic;
    @Input() public game: Game;
    @Input() public allItems: Item[];
    @Input() public rankSetting: RankSetting[];
    @Input() public relationType: RelationType;
    @Input() public actor: CharacterProfile;
    @Input() public upgrades: ItemUpgrade[];
    @Input() public upgradeProperties: UpgradeProperty[];

    public readonly relations: number[] = [0, 0.5, 1];
    public readonly relationsTitle: string[] = ['enemy', 'neutral', 'friend'];
    public selectedRelationId: number = 1;
    public relation: number = this.relations[1];
    public selectedDiscount: MechanicDiscount;
    public discounts: MechanicDiscount[];
    public discountSelectors: FactorSelector[] = [];
    @Input() public discountSelectorConfigs: MechanicDiscountSelectorConfig[] = [];
    public selectedItem: UpgradableItem;
    public selectedItemForUpgrades: UpgradableItem;
    public selectedItemUpgrade: ItemUpgrade;

    protected readonly asWeapon = asWeapon;
    protected readonly asUpgradable = asUpgradable;

    // the weapon/outfit sections of the template are guarded by $type checks,
    // so these casts are safe where they are used
    public get selectedWeapon(): Weapon {
        return this.selectedItem as Weapon;
    }

    public get selectedWeaponForUpgrades(): Weapon {
        return this.selectedItemForUpgrades as Weapon;
    }

    public get selectedOutfit(): Outfit {
        return this.selectedItem as Outfit;
    }

    public get selectedOutfitForUpgrades(): Outfit {
        return this.selectedItemForUpgrades as Outfit;
    }

    public relationTypeEnum = RelationType;
    public itemsToRepait: Item[];
    public Math: Math = Math;
    public itemTooltipComponent: any = ItemTooltipComponent;

    public repairPriceFactor: number = 0.6;
    public weaponAmmo: Item[] = [];
    public selectedAmmo: Item | null = null;
    public selectedBaseAmmo: Item | null = null;
    public includeAmmoPriceInShot: boolean = false;
    private readonly ammoPriceSettingKey = 'mechanic-include-ammo-price-in-shot';

    public recoilTimeChart: any;
    public weaponDynamicChart: any;
    public outfitStatsChart: any;

    public itemDamage: MechanicWeaponDamage[];
    public upgradedItemDamage: MechanicWeaponDamage[];
    public shareUrl: string = '';

    public readonly copMaxProperties = {
        radio_zone_max_power: 0.03,
        fire_zone_max_power: 0.2,
        acid_zone_max_power: 0.2,
        psi_zone_max_power: 0.1,
        electra_zone_max_power: 0.8,
        max_power_restore_speed: 0.020,
        max_fire_wound_protection: 1.45,
        max_wound_protection: 0.5,
        max_explo_protection: 0.55,
        bleeding_v: 0.002,
        health_restore_v: 0.0001
    }

    public readonly csMaxProperties = {
        radio_zone_max_power: 0.166,
        fire_zone_max_power: 0.166,
        acid_zone_max_power: 0.166,
        psi_zone_max_power: 0.166,
        electra_zone_max_power: 0.166,
        max_fire_wound_protection: 1.45,
        max_wound_protection: 0.5,
        max_explo_protection: 0.55,
        bleeding_v: 0.002,
        health_restore_v: 0.0003
    }

    constructor(
        private mapService: MapService,
        protected translate: TranslateService,
        private compare: CompareService,
        private shareLinks: ShareLinkService) { }

    private async ngOnInit(): Promise<void> {
        const storedAmmoPriceSetting = localStorage.getItem(this.ammoPriceSettingKey);
        this.includeAmmoPriceInShot = storedAmmoPriceSetting === 'true';

        this.shareUrl = this.shareLinks.forMarker(
            this.game.uniqueName,
            this.mechanic.z,
            this.mechanic.x,
            'mechanics',
            { name: this.mechanic.spawnName }
        );

        if (this.mechanic.itemsForUpgrader?.length > 0) {
            this.itemsToRepait = [];

            for (let inv of this.mechanic.itemsForUpgrader) {
                let item = this.allItems.find(y => y.uniqueName == inv) as Item;

                if (item) {
                    this.itemsToRepait.push(item);
                }
            }

            this.itemsToRepait.sort((x, y) => {
                let dw = x.width - y.width;

                if (dw != 0) {
                    return -dw;
                }

                return y.area - x.area;
            })
        }

        this.selectedDiscount = new MechanicDiscount();
        this.selectedDiscount.condition = '';
        this.selectedDiscount.value = 1;

        if (this.mechanic.discounts?.length > 0) {
            this.discounts = [];

            for (let discount of this.mechanic.discounts) {
                let discountNew = JSON.parse(JSON.stringify(discount));
                discountNew.conditions = discount.condition.split(' ').map(x => x.replace('+', '').replace('=', ''));
                this.discounts.push(discountNew);
            }

            if (this.discounts.length > 0) {
                this.discounts.push(this.selectedDiscount);
                this.discounts.reverse();
            }
        }
        this.configureDiscountSelectors();
        this.applyDiscountFromSelectors();
    }

    public addItemToCompare(item: Item, event?: Event): void {
        event?.stopPropagation();

        if (isWeapon(item)) {
            if (this.compare.addWeaponToCompare(item, this.game.gameStyle)) {
                this.compare.open();
            }
        }
        else if (isOutfit(item)) {
            if (this.compare.addOutfitToCompare(item, this.game.gameStyle)) {
                this.compare.open();
            }
        }
    }

    public selectDiscount(discount: MechanicDiscount): void {
        this.selectedDiscount = discount;
    }

    public selectDiscountCondition(condition: string): void {
        const discount = this.discounts?.find(x => x.condition == condition);
        if (discount) {
            this.selectDiscount(discount);
        }
    }

    private configureDiscountSelectors(): void {
        const config = this.discountSelectorConfigs?.find(x => x.mechanic == this.mechanic.profile.name);
        if (!config || !this.mechanic.discounts?.length) {
            return;
        }

        this.discountSelectors = buildFactorSelectors(
            config.selectors,
            this.mechanic.discounts.map(discount => discount.condition),
            'discount_default'
        );
    }

    public selectDiscountSelector(selector: FactorSelector, condition: string): void {
        selector.selectedCondition = condition;
        this.applyDiscountFromSelectors();
    }

    private applyDiscountFromSelectors(): void {
        if (!this.discountSelectors.length || !this.discounts?.length) {
            return;
        }

        const matched = matchCondlist(
            this.mechanic.discounts,
            discount => discount.condition,
            collectWorldTokens(this.discountSelectors)
        );
        const matchedView = matched
            ? this.discounts.find(discount => discount.condition === matched.condition)
            : this.discounts.find(discount => !discount.condition);

        if (matchedView) {
            this.selectDiscount(matchedView);
        }
    }

    public selectAmmo(ammo: Item): void {
        this.selectedAmmo = ammo;

        if (this.sameAmmoClass(this.selectedWeapon, this.selectedWeaponForUpgrades)) {
            this.selectedBaseAmmo = ammo;
        }
    }

    public ammoRoundPrice(ammo: Item | null): number {
        if (!ammo?.boxSize) {
            return 0;
        }

        return ammo.price / ammo.boxSize;
    }

    public roundPrice(value: number): number {
        return Math.ceil(value * 100) / 100;
    }

    public shotPrice(conditionShotDec: number, ammo: Item | null): number {
        const wear = conditionShotDec * this.selectedWeapon.price * this.repairPriceFactor * this.selectedDiscount.value;
        const ammoPrice = this.includeAmmoPriceInShot ? this.ammoRoundPrice(ammo) : 0;

        return this.roundPrice(wear + ammoPrice);
    }

    public setIncludeAmmoPriceInShot(value: boolean): void {
        this.includeAmmoPriceInShot = value;
        localStorage.setItem(this.ammoPriceSettingKey, String(value));
    }

    public selectItem(item: Item): void {
        this.weaponAmmo = [];
        this.selectedAmmo = null;
        this.selectedBaseAmmo = null;
        this.selectedItem = JSON.parse(JSON.stringify(item));
        this.selectedItemForUpgrades = JSON.parse(JSON.stringify(this.selectedItem));
        let selectedItemUpgrade = this.upgrades.find(x => x.item == item.uniqueName) as ItemUpgrade;
        let lockedUpgrades = this.mechanic.upgradeConditions.filter(x => x.condition == 'false');

        if (this.recoilTimeChart) {
            this.recoilTimeChart.destroy();
        }

        if (this.weaponDynamicChart) {
            this.weaponDynamicChart.destroy();
        }

        if (this.outfitStatsChart) {
            this.outfitStatsChart.destroy();
        }

        for (let up of lockedUpgrades) {
            up.upgrade = up.upgrade.replace('_sect_', '_');
        }

        if (selectedItemUpgrade) {
            this.selectedItemUpgrade = JSON.parse(JSON.stringify(selectedItemUpgrade));

            if (this.selectedItemForUpgrades.installedUpgrades && this.selectedItemForUpgrades.installedUpgrades.length > 0) {
                for (let section of this.selectedItemUpgrade.upgradeSections) {
                    let isBlocked = false;
                    for (let upgrade of section.elements) {
                        upgrade.isBlocked = isBlocked;
                        upgrade.isInstalled = this.selectedItemForUpgrades.installedUpgrades.includes(upgrade.name);
                        if (upgrade.isInstalled) {
                            isBlocked = true;
                            upgrade.isPreinstall = true;

                            let effectsPropsUp = Object.keys(upgrade.propertiesEffects);
                            let effectsValuesUp = Object.values(upgrade.propertiesEffects);

                            for (let i = 0; i < effectsPropsUp.length; i++) {
                                this.compare.applyUpgradeEffect(this.selectedItem, effectsPropsUp[i], effectsValuesUp[i], 1);
                                this.compare.applyUpgradeEffect(this.selectedItemForUpgrades, effectsPropsUp[i], effectsValuesUp[i], 1);
                            }
                        }
                    }

                    if (isBlocked) {
                        section.elements.filter(x => !x.isInstalled).forEach(x => {
                            x.isBlocked = true
                            x.isPreinstall = true;
                        });
                    }
                }
            }

            let branchId: number = 0;

            for (let section of this.selectedItemUpgrade.upgradeSections) {
                if (section.branch == null || section.branch < 0) {
                    section.branch = branchId++;

                    if (section.elements) {
                        let branchElements: Upgrade[] = [];

                        for (let element of section.elements) {
                            branchElements.push(element);
                            if (lockedUpgrades.some(x => x.upgrade == element.name)) {
                                element.isLocked = true;
                            }
                        }

                        for (let element of branchElements) {
                            if (element.effects) {
                                for (let effect of element.effects) {
                                    let anotherSection = this.selectedItemUpgrade.upgradeSections.find(x => x.name == effect);

                                    if (anotherSection) {
                                        anotherSection.branch = section.branch;

                                        if (!anotherSection.needPreviousUpgrade) {
                                            anotherSection.needPreviousUpgrade = [];
                                        }

                                        if (!anotherSection.needPreviousUpgrade.includes(element.name)) {
                                            anotherSection.needPreviousUpgrade.push(element.name);
                                        }

                                        if (anotherSection.elements) {
                                            let needPrev: boolean = true;

                                            if (this.selectedItemForUpgrades.installedUpgrades && this.selectedItemForUpgrades.installedUpgrades.length > 0) {
                                                needPrev = !anotherSection.needPreviousUpgrade.some(item => this.selectedItemForUpgrades.installedUpgrades.includes(item));
                                            }

                                            for (let aElement of anotherSection.elements) {
                                                branchElements.push(aElement);
                                                aElement.needPreviousUpgrades = needPrev;

                                                if (lockedUpgrades.some(x => x.upgrade == aElement.name)) {
                                                    aElement.isLocked = true;
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        else {
            this.selectedItemUpgrade = undefined as unknown as ItemUpgrade;
        }

        if (isWeapon(item)) {
            this.loadWeaponAmmo(this.selectedWeapon, this.selectedWeaponForUpgrades);

            const uniqueDamage: number[] = [...new Set(this.selectedWeapon.hitPower)];

            if (uniqueDamage.length == 1) {
                //itemDamage
                let damage: MechanicWeaponDamage = new MechanicWeaponDamage();
                damage.value = uniqueDamage[0] * 100;

                let shotsPerSec: number = item.rpm / 60;

                if (shotsPerSec > item.ammoMagazineSize) {
                    shotsPerSec = item.ammoMagazineSize;
                }

                damage.valuePerSecound = this.Math.floor(shotsPerSec * damage.value);
                damage.valuePerMag = this.Math.floor(item.ammoMagazineSize * damage.value);

                this.itemDamage = [damage];
                this.upgradedItemDamage = [damage];
            }

            this.resetWeaponStats();
        }

        if (this.selectedItem.$type == "outfit") {
            this.resetOutfitStats();
        }
    }

    public selectUpgrade(model: UpgradeSelectedEventModel): void {
        let upgrade: Upgrade = model.upgrade;
        let upgradeSection: UpgradeSection = model.upgradeSection;

        if (upgrade.isPreinstall) {
            return;
        }

        this.compare.selectUpgrade(upgrade, upgradeSection, this.selectedItemForUpgrades, model.selectedItemUpgrade, this.game.gameStyle == 'cs');

        if (this.itemDamage) {
            const upgradedWeapon = this.selectedWeaponForUpgrades;
            const uniqueDamage: number[] = [...new Set(upgradedWeapon.hitPower)];

            let damage: MechanicWeaponDamage = new MechanicWeaponDamage();
            damage.value = uniqueDamage[0] * 100;

            let shotsPerSec: number = upgradedWeapon.rpm / 60;

            if (shotsPerSec > upgradedWeapon.ammoMagazineSize) {
                shotsPerSec = upgradedWeapon.ammoMagazineSize;
            }

            damage.valuePerSecound = this.Math.floor(shotsPerSec * damage.value);
            damage.valuePerMag = this.Math.floor(upgradedWeapon.ammoMagazineSize * damage.value);

            this.upgradedItemDamage = [damage];
        }

        if (this.selectedItem.$type == "weapon") {
            this.loadWeaponAmmo(this.selectedWeapon, this.selectedWeaponForUpgrades);
            this.resetWeaponStats();
        }

        if (this.selectedItem.$type == "outfit") {
            this.resetOutfitStats();
        }
    }

    public selectedItemHasUpgrade(upgrade: string): boolean {
        return this.selectedItem.installedUpgrades?.includes(upgrade);
    }

    public setRelationSelect(relation: string): void {
        this.selectedRelationId = parseInt(relation);
        this.relation = this.relations[this.selectedRelationId];
        //this.recalculateSection();
    }

    public setRelationSelectRange(relation: string): void {
        this.relation = parseFloat(relation);
        //this.recalculateSection();
    }

    private loadWeaponAmmo(base: Weapon, upgraded: Weapon): void {
        const baseAmmo = this.resolveAmmo(base.ammoClass);
        const upgradedAmmo = this.sameAmmoClass(base, upgraded) ? baseAmmo : this.resolveAmmo(upgraded.ammoClass);

        if (!this.selectedBaseAmmo || !baseAmmo.some(ammo => ammo.uniqueName == this.selectedBaseAmmo?.uniqueName)) {
            this.selectedBaseAmmo = baseAmmo[0] ?? null;
        }

        this.weaponAmmo = upgradedAmmo;

        if (upgradedAmmo == baseAmmo) {
            this.selectedAmmo = this.selectedBaseAmmo;
            return;
        }

        if (!this.selectedAmmo || !upgradedAmmo.some(ammo => ammo.uniqueName == this.selectedAmmo?.uniqueName)) {
            this.selectedAmmo = upgradedAmmo[0] ?? null;
        }
    }

    private resolveAmmo(names: string[] | null | undefined): Item[] {
        return (names ?? [])
            .map(name => this.allItems?.find(item => item.uniqueName == name))
            .filter((item): item is Item => !!item);
    }

    private sameAmmoClass(base: Weapon, upgraded: Weapon): boolean {
        const left = base.ammoClass ?? [];
        const right = upgraded.ammoClass ?? [];

        return left.length == right.length && left.every((name, index) => name == right[index]);
    }

    private resetWeaponStats(): void {
        const weapon = this.selectedWeapon;
        const upgradedWeapon = this.selectedWeaponForUpgrades;

        let maxTime = (60 / weapon.rpm) * weapon.ammoMagazineSize;
        let shots: BubbleDataPoint[] = [];
        let shotsZoom: BubbleDataPoint[] = [];
        let shotsUp: BubbleDataPoint[] = [];
        let shotsUpZoom: BubbleDataPoint[] = [];

        let shoptsProps: string[] = ['camDispersion', 'camDispersionInc', 'camDispertionFrac', 'camMaxAngle', 'rpm', "ammoMagazineSize"];
        let shoptsZoomProps: string[] = ['zoomCamDispersion', 'zoomCamDispersionInc', 'zoomCamDispertionFrac', 'zoomCamMaxAngle', 'rpm', "ammoMagazineSize"];

        shots = this.calculateWeaponShots(weapon, shoptsProps[0], shoptsProps[1], shoptsProps[2], shoptsProps[3]);

        if (weapon.zoomCamDispersion > 0) {
            shotsZoom = this.calculateWeaponShots(weapon, shoptsZoomProps[0], shoptsZoomProps[1], shoptsZoomProps[2], shoptsZoomProps[3]);

            if (!this.hasSameProps(weapon, upgradedWeapon, shoptsZoomProps)) {
                shotsUpZoom = this.calculateWeaponShots(upgradedWeapon, shoptsZoomProps[0], shoptsZoomProps[1], shoptsZoomProps[2], shoptsZoomProps[3]);
            }
        }

        if (!this.hasSameProps(weapon, upgradedWeapon, shoptsProps)) {
            shotsUp = this.calculateWeaponShots(upgradedWeapon, shoptsProps[0], shoptsProps[1], shoptsProps[2], shoptsProps[3]);
        }

        let n = 20;

        let maxDist = Math.max(upgradedWeapon.fireDistance, weapon.fireDistance);

        let dx = maxDist / n;

        let dynamic: BubbleDataPoint[] = [];
        let dynamicUp: BubbleDataPoint[] = [];

        for (let i = 0; i < n + 1; i++) {
            let x = dx * i;

            let time = x / weapon.bulletSpeed;
            let d = this.bulletDinamic(weapon.bulletSpeed, 0, 0, time)
            dynamic.push({ x: d[0], y: d[1] });

            if (weapon.bulletSpeed != upgradedWeapon.bulletSpeed) {
                let timeUp = x / upgradedWeapon.bulletSpeed;
                let dUp = this.bulletDinamic(upgradedWeapon.bulletSpeed, 0, 0, timeUp)
                dynamicUp.push({ x: dUp[0], y: dUp[1] });
            }
        }

        if (this.recoilTimeChart) {
            this.recoilTimeChart.destroy();
        }

        let recoilDatasets: any = [];

        if (shotsUp.length > 0) {
            recoilDatasets.push(
                {
                    data: shotsUp,
                    label: this.translate.instant('recoil-up'),
                    backgroundColor: 'rgba(255, 99, 132, 0.2)',
                    borderColor: 'rgb(255, 99, 132)',
                }
            );
        };

        recoilDatasets.push(
            {
                data: shots,
                label: this.translate.instant('recoil-base'),
                backgroundColor: 'rgba(54, 162, 235, 0.2)',
                borderColor: 'rgb(54, 162, 235)',
                pointRadius: 5
            }
        );

        if (shotsUpZoom.length > 0) {

            recoilDatasets.push(
                {
                    data: shotsUpZoom,
                    label: this.translate.instant('recoil-zoom-up'),
                    backgroundColor: 'rgba(255, 0, 0, 0.2)',
                    borderColor: 'rgb(255, 0, 0)',
                }
            );
        }

        if (shotsZoom.length > 0) {

            recoilDatasets.push(
                {
                    data: shotsZoom,
                    label: this.translate.instant('recoil-zoom-base'),
                    backgroundColor: 'rgba(255, 255, 255, 0.2)',
                    borderColor: 'rgb(255, 255, 255)',
                    pointRadius: 5
                }
            );
        }

        this.recoilTimeChart = new Chart("dispersion-chart-canvas", {
            type: 'line',
            data: {
                datasets: recoilDatasets
            },
            options: {
                scales: {
                    x: {
                        type: 'linear'
                    }
                },
                parsing: false
            }
        });

        if (this.weaponDynamicChart) {
            this.weaponDynamicChart.destroy();
        }

        const datasets: any[] = [
            {
                data: dynamic,
                label: this.translate.instant('recoil-base'),
                backgroundColor: 'rgba(54, 162, 235, 0.2)',
                borderColor: 'rgb(54, 162, 235)',
                pointRadius: 5
            }
        ];

        if (dynamicUp && dynamicUp.length > 0) {
            datasets.push({
                data: dynamicUp,
                label: this.translate.instant('recoil-up'),
                backgroundColor: 'rgba(255, 99, 132, 0.2)',
                borderColor: 'rgb(255, 99, 132)',
            });
        }

        this.weaponDynamicChart = new Chart("dynamic-chart-canvas", {
            type: 'line',
            data: {
                datasets: datasets
            },
            options: {
                scales: {
                    x: {
                        type: 'linear'
                    }
                },
                parsing: false
            }
        });

        /*this.weaponDynamicChart = new Chart("dynamic-chart-canvas", {
          type: 'line',
    
          data: {
            datasets: [{
              data: dynamic,
    
              backgroundColor: 'white',
              borderColor: 'white',
              borderWidth: 2,
              label: 'Базова',
              hoverBackgroundColor: 'rgba(255, 99, 132, 0.8)',
              hoverBorderColor: 'rgba(255, 99, 132, 1)',
              hoverBorderWidth: 3,
            },
            {
              data: dynamicUp,
    
              backgroundColor: 'green',
              borderColor: 'green',
              borderWidth: 2,
              label: 'Модифікована',
              hoverBackgroundColor: 'green',
              hoverBorderColor: 'white',
              hoverBorderWidth: 3,
            },
          ]
          },
          options: {
            scales: {
              x: {
                beginAtZero: true
              }
            }
          }
        });*/
    }

    private calculateWeaponShots(item: Weapon, camDispersion: string, camDispersionInc: string, camDispertionFrac: string, camMaxAngle: string): any[] {
        let shots: any[] = [];
        let currentTime = 0;
        let currentAngle = 0;
        let deltaTime = (60 / item.rpm);

        let itemAsAny = item as any;

        for (let shot = 0; shot < item.ammoMagazineSize; shot++) {
            shots.push({ x: currentTime, y: currentAngle, r: 1 });

            currentTime += deltaTime;
            let angle = (itemAsAny[camDispersion] + itemAsAny[camDispersionInc] * (shot + 1)) * itemAsAny[camDispertionFrac];
            currentAngle += angle;

            if (currentAngle > itemAsAny[camMaxAngle]) {
                currentAngle = itemAsAny[camMaxAngle];
            }
        }

        return shots;
    }

    private resetOutfitStats(): void {

        if (this.outfitStatsChart) {
            this.outfitStatsChart.destroy();
        }
        /*
        public burnProtection : number;
        public shockProtection : number;
        public radiationProtection : number;
        public chemicalBurnProtection : number;
        public telepaticProtection : number;
        public strikeProtection : number;
        public explosionProtection : number;
        public woundProtection : number;
        public hitFractionActor : number;
        public powerLoss : number;
        public artefactCount : number;*/

        const outfit = this.selectedOutfit;
        const upgradedOutfit = this.selectedOutfitForUpgrades;

        let itemStats = [
            outfit.burnProtection,
            outfit.shockProtection,
            outfit.radiationProtection,
            outfit.chemicalBurnProtection,
            outfit.strikeProtection,
            outfit.explosionProtection,
            outfit.woundProtection,
            /*outfit.hitFractionActor,
            outfit.powerLoss,
            outfit.artefactCount,*/
        ]

        let itemStatsUp = [
            upgradedOutfit.burnProtection,
            upgradedOutfit.shockProtection,
            upgradedOutfit.radiationProtection,
            upgradedOutfit.chemicalBurnProtection,
            upgradedOutfit.strikeProtection,
            upgradedOutfit.explosionProtection,
            upgradedOutfit.woundProtection,
            /*upgradedOutfit.hitFractionActor,
            upgradedOutfit.powerLoss,
            upgradedOutfit.artefactCount,*/
        ]

        /*this.outfitStatsChart = new Chart("outfit-stats-chart-canvas", {
          type: 'radar',
          data: {
            labels: [
              'burnProtection',
              'shockProtection',
              'radiationProtection',
              'chemicalBurnProtection',
              'strikeProtection',
              'explosionProtection',
              'woundProtection',
              'hitFractionActor',
              'powerLoss',
              'artefactCount',
            ],
            datasets: [
              {
                data: itemStatsUp,
                label: 'Модифікована',
                fill: true,
                backgroundColor: 'rgba(255, 99, 132, 0.2)',
                borderColor: 'rgb(255, 99, 132)',
                pointBackgroundColor: 'rgb(255, 99, 132)',
                pointBorderColor: '#fff',
                pointHoverBackgroundColor: '#fff',
                pointHoverBorderColor: 'rgb(255, 99, 132)'
              },
              {
                data: itemStats,
                label: 'Базова',
                fill: true,
                backgroundColor: 'rgba(54, 162, 235, 0.2)',
                borderColor: 'rgb(54, 162, 235)',
                pointBackgroundColor: 'rgb(54, 162, 235)',
                pointBorderColor: '#fff',
                pointHoverBackgroundColor: '#fff',
                pointHoverBorderColor: 'rgb(54, 162, 235)'
              },
            ]
          },
          options: {
            elements: {
              line: {
                borderWidth: 3
              }
            }
          },
        });*/
    }

    private bulletDinamic(v0: number, h0: number, a0: number, t: number): any {
        return [
            v0 * t * Math.cos(a0),
            h0 + v0 * t * Math.sin(a0) - (9.81 * t * t) / 2,
        ]
    }

    private hasSameUps(item: UpgradableItem, another: UpgradableItem): boolean {
        if (item.uniqueName != another.uniqueName) {
            return false;
        }

        if (item.installedUpgrades?.length != another.installedUpgrades?.length) {
            return false;
        }

        if (item.installedUpgrades?.length > 0) {
            for (let up of item.installedUpgrades) {
                if (!another.installedUpgrades?.includes(up)) {
                    return false;
                }
            }
        }

        return true;
    }

    private hasSameProps(item: UpgradableItem, another: UpgradableItem, properties: string[]): boolean {
        if (item.uniqueName != another.uniqueName) {
            return false;
        }

        let itemAsAny = item as any;
        let anotherAsAny = another as any;

        for (let i = 0; i < properties.length; i++) {
            let currentProp = properties[i];

            if (itemAsAny[currentProp] != anotherAsAny[currentProp])
            {
                return false;
            }
        }

        return true;
    }
}
