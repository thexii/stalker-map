import { ChangeDetectorRef, Component, EventEmitter, HostListener, inject, Output, ViewChild, ViewContainerRef } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { ToastService } from "../../services/toast.service";

@Component({
    selector: 'app-bottom-sheet-wrapper',
    standalone: true,
    imports: [],
    templateUrl: './bottom-sheet-wrapper.component.html',
    styleUrl: './bottom-sheet-wrapper.component.scss'
})

export class BottomSheetWrapperComponent {
    @Output() close = new EventEmitter<void>();
    @ViewChild('dynamicContent', { read: ViewContainerRef }) contentContainer!: ViewContainerRef;
    private cdr = inject(ChangeDetectorRef);
    private translate = inject(TranslateService);
    private toast = inject(ToastService);
    public isVisible: boolean = false;
    public sid = '';
    public spawnName = '';
    public fakeSpawnName = '';
    public shareUrl = '';

    private parentStyles: CSSStyleDeclaration;
    public parentHeight: number;
    public parentMaxHeight: number;

    public startY = 0;
    public isDragging = false;

    readonly closeHeight = 10;
    private closePosition: number = 100;

    private delta: number = 0;
    private currentPosition: number = 0;

    public onTouchStart(event: TouchEvent): void {
        this.startY = event.touches[0].clientY;
        let parent = (event.touches[0].target as HTMLElement).closest('.sheet-container');

        if (parent) {
            this.parentStyles = window.getComputedStyle(parent);
            this.parentHeight = parseFloat(this.parentStyles.height)
            this.parentMaxHeight = parseFloat(this.parentStyles.maxHeight)
        }

        this.closePosition = window.innerHeight * this.closeHeight / 100;

        this.isDragging = true;
    }

    public onMouseDown(event: MouseEvent): void {
        // Підтримка desktop: тягнемо sheet так само, як і на touch
        event.preventDefault();
        this.startY = event.clientY;

        const target = event.target as HTMLElement | null;
        let parent = target ? target.closest('.sheet-container') : null;
        if (!parent) {
            parent = document.querySelector('.sheet-container');
        }

        if (parent) {
            this.parentStyles = window.getComputedStyle(parent);
            this.parentHeight = parseFloat(this.parentStyles.height);
            this.parentMaxHeight = parseFloat(this.parentStyles.maxHeight);
        }

        this.closePosition = window.innerHeight * this.closeHeight / 100;
        this.isDragging = true;
    }

    @HostListener('document:touchmove', ['$event'])
    public onTouchMove(event: TouchEvent): void {
        if (!this.isDragging) return;

        this.delta = event.touches[0].clientY - this.startY;

        if (this.parentHeight < this.parentMaxHeight && this.currentPosition + this.delta < 0) {
            this.delta = 0 - this.currentPosition;
        }
    }

    @HostListener('document:mousemove', ['$event'])
    public onMouseMove(event: MouseEvent): void {
        if (!this.isDragging) return;

        this.delta = event.clientY - this.startY;

        // Та сама логіка clamp, що і для touchmove
        if (this.parentHeight < this.parentMaxHeight && this.currentPosition + this.delta < 0) {
            this.delta = 0 - this.currentPosition;
        }
    }

    @HostListener('document:touchend')
    public onTouchEnd(): void {
        if (!this.isDragging) return;
        this.isDragging = false;
        this.currentPosition = this.currentPosition + this.delta;
        this.delta = 0;

        if (this.parentHeight - this.currentPosition <= this.closePosition) {
            this.closeSheet();
        }
    }

    @HostListener('document:mouseup')
    public onMouseUp(): void {
        if (!this.isDragging) return;

        this.isDragging = false;
        this.currentPosition = this.currentPosition + this.delta;
        this.delta = 0;

        if (this.parentHeight - this.currentPosition <= this.closePosition) {
            this.closeSheet();
        }
    }

    public async copySid(): Promise<void> {
        if (!this.sid) {
            return;
        }

        try {
            await navigator.clipboard.writeText(this.sid);
            this.toast.show(this.translate.instant('sidCopied'));
        } catch {
            // Clipboard may be unavailable (non-secure context, permissions).
        }
    }

    public async copyName(): Promise<void> {
        if (!this.spawnName) {
            return;
        }

        try {
            await navigator.clipboard.writeText(this.spawnName);
            this.toast.show(this.translate.instant('nameCopied'));
        } catch {
            // Clipboard may be unavailable (non-secure context, permissions).
        }
    }

    public closeSheet(): void {
        this.isVisible = false;
        this.sid = '';
        this.spawnName = '';
        this.fakeSpawnName = '';
        this.shareUrl = '';
        this.close.emit();
        this.contentContainer.clear();
        this.cdr.detectChanges();
    }

    public async share(): Promise<void> {
        const url = this.shareUrl;
        if (!url) {
            return;
        }

        const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
        const native = nav.userAgentData?.mobile === true || /iPhone|iPod|Android/i.test(navigator.userAgent);
        if (native && typeof navigator.share === 'function') {
            try {
                await navigator.share({ url });
            } catch (err) {
                if ((err as Error)?.name !== 'AbortError') {
                    await this.copyShareUrl(url);
                }
            }
            return;
        }

        await this.copyShareUrl(url);
    }

    private async copyShareUrl(url: string): Promise<void> {
        try {
            await navigator.clipboard.writeText(url);
            this.toast.show(this.translate.instant('shareLinkCopied'));
        } catch {
            // Clipboard may be unavailable (non-secure context, permissions).
        }
    }

    public show(): void {
        this.isVisible = true;
        this.currentPosition = 0;
        this.delta = 0;
        this.cdr.detectChanges();
    }

    get transformStyle(): string {
        return `translateY(${this.currentPosition + this.delta}px)`;
    }
}