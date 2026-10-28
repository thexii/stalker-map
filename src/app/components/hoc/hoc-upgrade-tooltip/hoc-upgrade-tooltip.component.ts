import { Component, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { HocUpgradeNodeView } from '../../../models/hoc/upgrades';

@Component({
    selector: 'app-hoc-upgrade-tooltip',
    imports: [TranslatePipe],
    templateUrl: './hoc-upgrade-tooltip.component.html',
    styleUrl: './hoc-upgrade-tooltip.component.scss',
})
export class HocUpgradeTooltipComponent {
    @Input() node: HocUpgradeNodeView;

    protected get repairPercent(): string {
        const percent = (this.node?.repair ?? 0) * 100;
        const digits = percent >= 10 ? 0 : 1;
        return percent.toFixed(digits);
    }
}
