import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { asUpgradable, Item } from '../../../models/item.model';
import { ItemTooltipComponent } from '../../tooltips/item-tooltip/item-tooltip.component';
import { TooltipDirective } from '../../tooltips/tooltip.directive';

@Component({
    selector: 'app-hoc-random-item',
    imports: [TooltipDirective],
    templateUrl: './hoc-random-item.html',
    styleUrl: './hoc-random-item.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class HocInventoryRandomItem {
    @Input() public item: Item;
    @Input() public chance: number;
    @Input() public min: number;
    @Input() public max: number;
    public itemTooltipComponent: any = ItemTooltipComponent;

    protected readonly asUpgradable = asUpgradable;
}