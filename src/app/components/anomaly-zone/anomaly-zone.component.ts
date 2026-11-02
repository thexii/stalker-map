import { Component, Input } from '@angular/core';
import { AnomalyZone } from '../../models/anomaly-zone';
import { TranslatePipe } from '@ngx-translate/core';
import { AnomalySpawnSectionView } from '../../models/anomaly-zone/anomaly-spawn-section.view.model';
import { Item } from '../../models/item.model';
import { StuffItem } from '../../models/stuff';
import { HiddenMarker } from '../../models/hidden-marker.model';
import { TooltipDirective } from '../tooltips/tooltip.directive';
import { ItemTooltipComponent } from '../tooltips/item-tooltip/item-tooltip.component';
import { ShareLinkService } from '../../services/share-link.service';

@Component({
    selector: 'app-anomaly-zone',
    standalone: true,
    imports: [TranslatePipe, TooltipDirective],
    templateUrl: './anomaly-zone.component.html',
    styleUrl: './anomaly-zone.component.scss'
})
export class AnomalyZoneComponent {
    @Input() public anomalZone: AnomalyZone;
    @Input() public game: { gameStyle: string, uniqueName: string };
    @Input() public stuffType: string;
    @Input() public allItems: Item[];
    @Input() public isUnderground: boolean;
    public itemTooltipComponent: any = ItemTooltipComponent;
    public hiddenMarker: HiddenMarker;
    public shareUrl: string = '';

    public Math: Math = Math;

    public spawnSections: AnomalySpawnSectionView[];
    public anomalies: { anomaly: string, count: number }[];

    constructor(private shareLinks: ShareLinkService) { }

    private async ngOnInit(): Promise<void> {
        if (this.anomalZone.anomaliySpawnSections?.length > 0) {
            this.spawnSections = [];

            for (let ss of this.anomalZone.anomaliySpawnSections) {
                let ssv = new AnomalySpawnSectionView();
                ssv.maxCapacity = ss.maxCapacity;
                ssv.count = ss.count;
                ssv.anomalyUniqueName = ss.anomalyUniqueName;
                ssv.anomalySpawnItems = ss.anomalySpawnItems.map(
                    x => {
                        let item = this.allItems.find(y => y.uniqueName == x.uniqueName) as Item;
                        let model: StuffItem = new StuffItem();
                        model.item = item;
                        model.probability = x.probability;
                        return model;
                    }
                );

                this.spawnSections.push(ssv);
            }
        }

        if (this.anomalZone.anomalies) {
            this.anomalies = [];
            for (let anomaly in this.anomalZone.anomalies) {
                this.anomalies.push({ anomaly: anomaly, count: this.anomalZone.anomalies[anomaly] as number });
            }
        }

        this.shareUrl = this.shareLinks.forMarker(
            this.game.uniqueName,
            this.anomalZone.z,
            this.anomalZone.x,
            this.stuffType || 'anomaly-zone',
            { isUnderground: this.isUnderground, locationId: this.anomalZone.locationId, name: this.anomalZone.spawnName }
        );
        this.hiddenMarker = HiddenMarker.anomalZone(
            this.anomalZone,
            this.game.uniqueName,
            this.isUnderground,
            this.stuffType || 'anomaly-zone'
        );
    }
}
