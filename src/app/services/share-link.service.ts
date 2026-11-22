import { Injectable } from '@angular/core';
import { Params } from '@angular/router';
import { LocaleService } from './locale.service';
import { findLayerMarker, getLayerMarkers, hasLevelChangerProperties } from '../leaflet/leaflet-setup';

/** Deep-link query contract used across trilogy and HoC maps. */
export interface MapDeepLink {
    /** Game world Z (Leaflet lat). Omitted when the link is addressed by sid or a unique spawn name. */
    lat?: number;
    /** Game world X (Leaflet lng). Omitted when the link is addressed by sid or a unique spawn name. */
    lng?: number;
    /**
     * Layer unique name, e.g. `stash`, `anomaly-zone-no-art`, `rich-stuff`.
     * Omitted from the URL when the marker is addressed by sid or a unique spawn name.
     */
    type: string;
    /** Underground location id when the marker is below ground. */
    underground?: number;
    /** HoC entity sid. Preferred over coordinates when the object has one. */
    sid?: string;
    /** Trilogy spawn section name. Used instead of coordinates only when it is unique on the map. */
    name?: string;
}

export interface MapDeepLinkLayers {
    name?: string;
    _layers?: Record<string, unknown>;
}

@Injectable({ providedIn: 'root' })
export class ShareLinkService {
    public static readonly surfaceTolerance = 1;
    public static readonly undergroundTolerance = 1;
    public static readonly hiddenLayerName = 'hidden-markers';

    /** How many map entities use each spawn-name alias. Empty until a map indexes its data. */
    private spawnNameCounts = new Map<string, number>();

    constructor(private readonly locale: LocaleService) {}

    /** Rebuild the uniqueness index from every entity list on the loaded map. */
    public indexSpawnNames(groups: Array<Iterable<{ spawnName?: string | null; fakeSpawnName?: string | null }> | null | undefined>): void {
        this.spawnNameCounts.clear();
        for (const group of groups) {
            if (!group) {
                continue;
            }
            for (const entity of group) {
                const names = new Set([
                    this.toSpawnName(entity?.spawnName),
                    this.toSpawnName(entity?.fakeSpawnName),
                ]);
                for (const name of names) {
                    if (name) {
                        this.spawnNameCounts.set(name, (this.spawnNameCounts.get(name) ?? 0) + 1);
                    }
                }
            }
        }
    }

    /**
     * Share / deep-link URL without language prefix, e.g.
     * `/map/hoc?lat=…&lng=…&type=stash`.
     * Legacy redirect applies the recipient's preferred language from localStorage,
     * so sharing never overrides their UI language. SEO still uses `/{lang}/…`.
     */
    public build(game: string, link: MapDeepLink): string {
        return this.locale.absoluteNeutralMapUrl(game, this.queryFromLink(link));
    }

    /**
     * Build from in-game coordinates (z/x) and layer name.
     * `underground` is only attached when `isUnderground` is true.
     */
    public forMarker(
        game: string,
        z: number,
        x: number,
        type: string,
        options: { isUnderground?: boolean; locationId?: number | null; sid?: string | null; name?: string | null } = {}
    ): string {
        return this.build(game, this.markerDeepLink(z, x, type, options));
    }

    /**
     * Localized deep-link for crawlable HTML (content index pages).
     * Prefer this over `forMarker` when the URL itself should be language-specific.
     */
    public forMarkerLocalized(
        game: string,
        z: number,
        x: number,
        type: string,
        options: { isUnderground?: boolean; locationId?: number | null; sid?: string | null; name?: string | null } = {}
    ): string {
        const link = this.markerDeepLink(z, x, type, options);
        return this.locale.absoluteLocalizedMapUrl(game, this.queryFromLink(link));
    }

    public markerDeepLink(
        z: number,
        x: number,
        type: string,
        options: { isUnderground?: boolean; locationId?: number | null; sid?: string | null; name?: string | null } = {}
    ): MapDeepLink {
        const sid = typeof options.sid === 'string' && options.sid ? options.sid : undefined;
        const name = this.addressableSpawnName(options.name);
        const underground =
            options.isUnderground && options.locationId != null && options.locationId > 0
                ? options.locationId
                : undefined;

        // A sid or a unique spawn name is enough to find a surface marker. Underground still
        // needs coordinates, because the marker is opened after the level changer shifts the map.
        if ((sid || name) && !underground) {
            return { sid, name, type: '' };
        }

        return {
            lat: z,
            lng: x,
            type,
            sid,
            name,
            underground,
        };
    }

    public parse(params: Params | Record<string, unknown>): MapDeepLink | null {
        const rawSid = params['sid'];
        const sid = rawSid == null || rawSid === '' ? undefined : String(rawSid);
        const name = this.toSpawnName(params['name']);
        const lat = this.toNumber(params['lat']);
        const lng = this.toNumber(params['lng']);
        const rawType = params['type'];
        const type = rawType == null || rawType === '' ? '' : String(rawType);
        const underground = this.toNumber(params['underground']);
        const undergroundId = underground != null && underground > 0 ? underground : undefined;

        if ((sid || name) && !undergroundId) {
            return { sid, name, type };
        }

        if (lat == null || lng == null) {
            return null;
        }

        return {
            lat,
            lng,
            type,
            sid,
            name,
            underground: undergroundId,
        };
    }

    public findSurfaceMarker(
        layers: MapDeepLinkLayers[],
        link: MapDeepLink,
        options: { includeHidden?: boolean } = {}
    ): any | null {
        const includeHidden = options.includeHidden !== false;
        const layerNames = [link.type];

        if (includeHidden) {
            layerNames.push(ShareLinkService.hiddenLayerName);
        }

        if (link.name) {
            const name = link.name;
            return this.findMarker(layers, (candidate) => this.markerHasSpawnName(candidate, name), link.type, includeHidden);
        }

        if (link.sid) {
            return this.findMarker(layers, (candidate) => this.markerSid(candidate) === link.sid, link.type, includeHidden);
        }

        for (const name of layerNames) {
            if (!name) {
                continue;
            }

            const layer = layers.find((item) => item.name === name);
            if (!layer) {
                continue;
            }

            const marker = findLayerMarker(layer, (candidate) =>
                this.markerMatchesLink(candidate, link)
            );

            if (marker) {
                return marker;
            }

            // HoC / markers without stamped properties.coordinates
            for (const candidate of Object.values(layer._layers ?? {}) as any[]) {
                if (this.markerMatchesLink(candidate, link)) {
                    return candidate;
                }
            }
        }

        return null;
    }

    public findUndergroundEntrance(
        levelChangersLayer: MapDeepLinkLayers | undefined,
        undergroundId: number
    ): any | null {
        if (!levelChangersLayer) {
            return null;
        }

        return (
            findLayerMarker(
                levelChangersLayer,
                (marker) =>
                    hasLevelChangerProperties(marker.properties) &&
                    marker.properties.levelChanger.destinationLocationId == undergroundId
            ) ?? null
        );
    }

    public findUndergroundMarker(
        layers: MapDeepLinkLayers[],
        link: MapDeepLink,
        shift: { zShift: number; xShift: number }
    ): any | null {
        if (link.name || link.sid) {
            const matched = this.findMarker(
                layers,
                (candidate) =>
                    (!!link.name && this.markerHasSpawnName(candidate, link.name)) ||
                    (!link.name && !!link.sid && this.markerSid(candidate) === link.sid),
                link.type,
                true
            );
            if (matched) {
                return matched;
            }
        }

        if (!link.type) {
            return null;
        }

        const layer = layers.find((item) => item.name === link.type);
        if (!layer) {
            return null;
        }

        if (link.lat == null || link.lng == null) {
            return null;
        }

        const targetLat = link.lat + shift.zShift;
        const targetLng = link.lng + shift.xShift;

        for (const marker of getLayerMarkers(layer)) {
            const latlng = (marker as any)._latlng ?? (marker as any).getLatLng?.();
            if (!latlng) {
                continue;
            }

            if (
                Math.abs(latlng.lat - targetLat) < ShareLinkService.undergroundTolerance &&
                Math.abs(latlng.lng - targetLng) < ShareLinkService.undergroundTolerance
            ) {
                return marker;
            }
        }

        return null;
    }

    public markerMatchesLink(marker: any, link: MapDeepLink): boolean {
        if (link.name) {
            return this.markerHasSpawnName(marker, link.name);
        }

        if (link.sid) {
            return this.markerSid(marker) === link.sid;
        }

        if (link.lat == null || link.lng == null) {
            return false;
        }

        const coords = this.resolveMarkerCoords(marker);
        if (!coords) {
            return false;
        }

        return (
            Math.abs(coords.lat - link.lat) < ShareLinkService.surfaceTolerance &&
            Math.abs(coords.lng - link.lng) < ShareLinkService.surfaceTolerance
        );
    }

    private queryFromLink(link: MapDeepLink): Record<string, string | number | undefined> {
        const addressed = !!(link.sid || link.name);
        if (addressed && !link.underground) {
            return {
                sid: link.sid,
                name: link.name,
            };
        }

        return {
            lat: link.lat,
            lng: link.lng,
            type: addressed ? undefined : link.type || undefined,
            sid: link.sid,
            name: link.name,
            underground: link.underground,
        };
    }

    private findMarker(
        layers: MapDeepLinkLayers[],
        predicate: (marker: any) => boolean,
        type: string,
        includeHidden: boolean
    ): any | null {
        const ordered: MapDeepLinkLayers[] = [];
        const push = (name: string) => {
            const layer = layers.find((item) => item.name === name);
            if (layer && !ordered.includes(layer)) {
                ordered.push(layer);
            }
        };

        if (type) {
            push(type);
        }
        if (includeHidden) {
            push(ShareLinkService.hiddenLayerName);
        }
        for (const layer of layers) {
            if (!ordered.includes(layer)) {
                ordered.push(layer);
            }
        }

        for (const layer of ordered) {
            const marker = findLayerMarker(layer, predicate);
            if (marker) {
                return marker;
            }

            for (const candidate of Object.values(layer._layers ?? {}) as any[]) {
                if (predicate(candidate)) {
                    return candidate;
                }
            }
        }

        return null;
    }

    private markerHasSpawnName(marker: any, name: string): boolean {
        const candidates = [
            marker?.properties?.spawnName,
            marker?.data?.spawnName,
            marker?.properties?.stuff?.spawnName,
            marker?.properties?.stalker?.spawnName,
            marker?.properties?.traderConfig?.spawnName,
            marker?.properties?.mechanic?.spawnName,
            marker?.properties?.zoneModel?.spawnName,
            marker?.properties?.lootBox?.spawnName,
            marker?.properties?.fakeSpawnName,
            marker?.data?.fakeSpawnName,
            marker?.properties?.stuff?.fakeSpawnName,
            marker?.properties?.stalker?.fakeSpawnName,
            marker?.properties?.traderConfig?.fakeSpawnName,
            marker?.properties?.mechanic?.fakeSpawnName,
            marker?.properties?.zoneModel?.fakeSpawnName,
            marker?.properties?.lootBox?.fakeSpawnName,
        ];

        for (const value of candidates) {
            if (this.toSpawnName(value) === name) {
                return true;
            }
        }

        return false;
    }

    /** A repeated spawn name cannot address a link on its own. */
    private addressableSpawnName(value: unknown): string | undefined {
        const name = this.toSpawnName(value);
        return name && this.spawnNameCounts.get(name) === 1 ? name : undefined;
    }

    private toSpawnName(value: unknown): string | undefined {
        return typeof value === 'string' && value ? value : undefined;
    }

    private markerSid(marker: any): string | undefined {
        const sid = marker?.properties?.sid ?? marker?.data?.sid;
        return typeof sid === 'string' && sid ? sid : undefined;
    }

    private resolveMarkerCoords(marker: any): { lat: number; lng: number } | null {
        if (marker?.properties?.coordinates) {
            return {
                lat: Number(marker.properties.coordinates.lat),
                lng: Number(marker.properties.coordinates.lng),
            };
        }

        const latlng = marker?.getLatLng?.() ?? marker?._latlng;
        if (latlng && latlng.lat != null && latlng.lng != null) {
            return { lat: Number(latlng.lat), lng: Number(latlng.lng) };
        }

        if (marker?.data?.z != null && marker?.data?.x != null) {
            return { lat: Number(marker.data.z), lng: Number(marker.data.x) };
        }

        return null;
    }

    private toNumber(value: unknown): number | null {
        if (value == null || value === '') {
            return null;
        }
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : null;
    }

}
