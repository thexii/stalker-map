import { Injectable } from '@angular/core';
import { HocUpgradeCatalog } from '../utils/hoc-upgrades';
import { HocUpgradesFile } from '../models/hoc/upgrades';
import { hocAssetUrl } from '../utils/asset-url';

@Injectable({
    providedIn: 'root',
})
export class HocUpgradesService {
    private loading: Promise<HocUpgradeCatalog> | null = null;

    load(): Promise<HocUpgradeCatalog> {
        if (!this.loading) {
            this.loading = fetch(hocAssetUrl('/assets/data/hoc/upgrades.json'))
                .then((response) => {
                    if (!response.ok) {
                        throw new Error(`upgrades.json ${response.status}`);
                    }

                    return response.json() as Promise<HocUpgradesFile>;
                })
                .then((file) => HocUpgradeCatalog.fromFile(file))
                .catch((error) => {
                    this.loading = null;
                    throw error;
                });
        }

        return this.loading;
    }
}
