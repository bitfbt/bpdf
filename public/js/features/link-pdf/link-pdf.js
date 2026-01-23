import { eventBus } from '../../core/events.js';

export class LinkPdfFeature {
    constructor() {
        this.isActive = false;
        this.feLinkBtn = document.getElementById('feLinkBtn');

        // Store link annotations (bounds + URL)
        this.linkAnnotations = []; // { pageNum, x, y, width, height, url }

        // Overlay divs for visual feedback
        this.overlays = [];

        this.bindEvents();
    }

    bindEvents() {
        if (this.feLinkBtn) {
            this.feLinkBtn.addEventListener('click', () => {
                console.log('Link button clicked');
                this.toggle(!this.isActive);
            });
        }

        eventBus.on('feature-selected', (feature) => {
            if (feature !== 'link-pdf' && this.isActive) {
                this.disable();
            }
        });

        eventBus.on('file-loaded', () => {
            this.isActive = false;
            this.linkAnnotations = [];
            this.clearOverlays();
            this.updateButtonState();
        });
    }

    toggle(active) {
        if (active) {
            this.enable();
        } else {
            this.disable();
        }
    }

    enable() {
        this.isActive = true;
        this.updateButtonState();
        eventBus.emit('feature-selected', 'link-pdf');
        this.setupClickListeners();
        this.setCursor(true);
        console.log('Link: Click anywhere on the PDF to create a link region');
    }

    disable() {
        this.isActive = false;
        this.updateButtonState();
        this.removeClickListeners();
        this.setCursor(false);
    }

    updateButtonState() {
        if (this.feLinkBtn) {
            this.feLinkBtn.classList.toggle('active', this.isActive);
        }
    }

    setCursor(enable) {
        const fullEditor = document.getElementById('fullEditorSection');
        const pageContainers = fullEditor?.querySelectorAll('.pdf-page-container') || [];
        pageContainers.forEach(c => {
            c.style.cursor = enable ? 'crosshair' : 'default';
        });
    }

    setupClickListeners() {
        const fullEditor = document.getElementById('fullEditorSection');
        const pageContainers = fullEditor?.querySelectorAll('.pdf-page-container') || [];

        pageContainers.forEach((container, index) => {
            const pageNum = index + 1;

            // Create overlay for capturing clicks
            const overlay = document.createElement('div');
            overlay.className = 'link-click-overlay';
            overlay.style.cssText = `
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                z-index: 200;
                cursor: crosshair;
            `;
            overlay.dataset.pageNum = pageNum;

            overlay.addEventListener('mousedown', (e) => this.startSelection(e, pageNum, container));
            overlay.addEventListener('mousemove', (e) => this.updateSelection(e, container));
            overlay.addEventListener('mouseup', (e) => this.endSelection(e, pageNum, container));

            container.appendChild(overlay);
            this.overlays.push(overlay);
        });
    }

    removeClickListeners() {
        this.overlays.forEach(overlay => {
            overlay.remove();
        });
        this.overlays = [];
    }

    // Selection box for drawing link region
    selectionStart = null;
    selectionBox = null;

    startSelection(e, pageNum, container) {
        if (!this.isActive) return;

        const rect = container.getBoundingClientRect();
        this.selectionStart = {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top
        };

        // Create selection box
        this.selectionBox = document.createElement('div');
        this.selectionBox.style.cssText = `
            position: absolute;
            border: 2px dashed #0066cc;
            background: rgba(0, 102, 204, 0.1);
            pointer-events: none;
            z-index: 201;
        `;
        container.appendChild(this.selectionBox);
    }

    updateSelection(e, container) {
        if (!this.selectionStart || !this.selectionBox) return;

        const rect = container.getBoundingClientRect();
        const currentX = e.clientX - rect.left;
        const currentY = e.clientY - rect.top;

        const x = Math.min(this.selectionStart.x, currentX);
        const y = Math.min(this.selectionStart.y, currentY);
        const width = Math.abs(currentX - this.selectionStart.x);
        const height = Math.abs(currentY - this.selectionStart.y);

        this.selectionBox.style.left = x + 'px';
        this.selectionBox.style.top = y + 'px';
        this.selectionBox.style.width = width + 'px';
        this.selectionBox.style.height = height + 'px';
    }

    endSelection(e, pageNum, container) {
        if (!this.selectionStart || !this.selectionBox) return;

        const rect = container.getBoundingClientRect();
        const endX = e.clientX - rect.left;
        const endY = e.clientY - rect.top;

        const x = Math.min(this.selectionStart.x, endX);
        const y = Math.min(this.selectionStart.y, endY);
        const width = Math.abs(endX - this.selectionStart.x);
        const height = Math.abs(endY - this.selectionStart.y);

        // Remove temp selection box
        this.selectionBox.remove();
        this.selectionBox = null;
        this.selectionStart = null;

        // Minimum size check
        if (width < 10 || height < 10) {
            console.log('Link: Selection too small, try again');
            return;
        }

        // Prompt for URL
        const url = prompt('Enter URL for this link region:', 'https://');
        if (!url || url === 'https://') return;

        // Get scale
        const canvas = container.querySelector('canvas');
        const scale = canvas ? canvas.width / container.offsetWidth : 1;

        // Add link annotation
        this.linkAnnotations.push({
            pageNum,
            x: x * scale,
            y: y * scale,
            width: width * scale,
            height: height * scale,
            url,
            scale
        });


        // Create invisible clickable overlay (no visible box)
        const linkOverlay = document.createElement('div');
        linkOverlay.className = 'link-region';
        linkOverlay.style.cssText = `
            position: absolute;
            left: ${x}px;
            top: ${y}px;
            width: ${width}px;
            height: ${height}px;
            cursor: pointer;
            z-index: 95;
        `;
        linkOverlay.dataset.url = url;
        linkOverlay.addEventListener('click', () => window.open(url, '_blank'));

        // Create tooltip element
        const tooltip = document.createElement('div');
        tooltip.className = 'link-tooltip';
        tooltip.innerHTML = `🔗 <a href="${url}" target="_blank">${url.length > 40 ? url.substring(0, 40) + '...' : url}</a>`;
        tooltip.style.cssText = `
            position: absolute;
            left: ${x}px;
            top: ${y - 32}px;
            background: #333;
            color: white;
            padding: 6px 10px;
            border-radius: 4px;
            font-size: 12px;
            white-space: nowrap;
            z-index: 300;
            box-shadow: 0 2px 8px rgba(0,0,0,0.3);
            display: none;
        `;
        tooltip.querySelector('a').style.cssText = 'color: #6bf; text-decoration: none;';
        container.appendChild(tooltip);

        // Show/hide tooltip on hover
        linkOverlay.addEventListener('mouseenter', () => {
            tooltip.style.display = 'block';
        });
        linkOverlay.addEventListener('mouseleave', () => {
            tooltip.style.display = 'none';
        });

        container.appendChild(linkOverlay);

        console.log('Link: Created link region at', x, y, 'to', url);
    }

    clearOverlays() {
        const fullEditor = document.getElementById('fullEditorSection');
        if (fullEditor) {
            fullEditor.querySelectorAll('.link-region').forEach(el => el.remove());
        }
    }

    getAnnotations() {
        console.log('Link: getAnnotations returning', this.linkAnnotations.length, 'annotations');
        return this.linkAnnotations.map(ann => ({
            type: 'link-annotation',
            ...ann
        }));
    }
}

export const linkPdfFeature = new LinkPdfFeature();
