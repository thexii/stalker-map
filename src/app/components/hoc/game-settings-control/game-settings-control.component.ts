import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { isGameDifficulty, isPlayerRank } from '../../../models/game-settings.model';
import { GameSettingsService } from '../../../services/game-settings.service';

@Component({
    selector: 'app-game-settings-control',
    standalone: true,
    imports: [TranslatePipe],
    templateUrl: './game-settings-control.component.html',
    styleUrl: './game-settings-control.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameSettingsControlComponent {
    protected readonly settings = inject(GameSettingsService);

    protected onDifficulty(event: Event): void {
        const value = (event.target as HTMLSelectElement).value;
        if (isGameDifficulty(value)) {
            this.settings.setDifficulty(value);
        }
    }

    protected onRank(event: Event): void {
        const value = (event.target as HTMLSelectElement).value;
        if (isPlayerRank(value)) {
            this.settings.setRank(value);
        }
    }
}
