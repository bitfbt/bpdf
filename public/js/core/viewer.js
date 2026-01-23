import * as pdfjsLib from '/lib/pdfjs/pdf.min.mjs';
import { eventBus } from './events.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/lib/pdfjs/pdf.worker.min.mjs';

export class Viewer {
    constructor() {
        this.pdfDoc = null;
        this.scale = 1.5; // Base scale (1.5 for better quality)
        this.zoomLevel = 100; // Display percentage
        this.minZoom = 50;
        this.maxZoom = 300;
        this.zoomStep = 25;
        this.container = null;
        this.isFullEditor = false;
        this.currentPageNum = 1; // Track current page for single-page view

        // Device pixel ratio for high-DPI displays
        this.pixelRatio = window.devicePixelRatio || 1;

        // Text Suppression for "Edit Mode"
        this.suppressText = false;
    }

    async loadDocument(data, password = null) {
        try {
            // Clone data to prevent "ArrayBuffer detached" error if we need to retry
            const dataCopy = data.slice ? data.slice(0) : new Uint8Array(data).slice(0);

            const params = { data: dataCopy };
            if (password) {
                params.password = password;
            }

            this.pdfDoc = await pdfjsLib.getDocument(params).promise;

            // Checks if the document is likely scanned (no text content on first page)
            try {
                const page = await this.pdfDoc.getPage(1);
                const textContent = await page.getTextContent();
                if (textContent.items.length === 0) {
                    const scannedModal = document.getElementById('scannedPdfModal');
                    if (scannedModal) {
                        scannedModal.classList.remove('hidden');
                    }
                }
            } catch (e) {
                console.warn('Failed to check for scanned document:', e);
            }

            this.currentPageNum = 1; // Reset to page 1 on new document
            return this.pdfDoc;
        } catch (error) {
            if (error.name === 'PasswordException') {
                const newPassword = await this.promptForPassword(error.code === 1);
                if (newPassword) {
                    return this.loadDocument(data, newPassword);
                }
            }
            throw error;
        }
    }

    promptForPassword(isFirstAttempt) {
        return new Promise((resolve) => {
            const modal = document.getElementById('passwordModal');
            if (!modal) {
                // Fallback to native prompt if custom modal is missing (e.g. on index.html)
                const password = prompt(isFirstAttempt ? 'Enter password to open this PDF:' : 'Incorrect password. Please try again:');
                resolve(password);
                return;
            }

            const form = document.getElementById('passwordModalForm');
            const input = document.getElementById('modalPasswordInput');
            const title = modal.querySelector('.password-modal-title');

            modal.classList.remove('hidden');
            input.value = '';
            input.focus();

            if (!isFirstAttempt) {
                title.innerText = 'Incorrect Password';
                title.style.color = '#dc3545';
                input.classList.add('error');
            } else {
                title.innerText = 'Password Required';
                title.style.color = '#333';
                input.classList.remove('error');
            }

            const onSubmit = (e) => {
                e.preventDefault();
                const password = input.value;
                if (password) {
                    cleanup();
                    resolve(password);
                }
            };

            const cleanup = () => {
                modal.classList.add('hidden');
                form.removeEventListener('submit', onSubmit);
            };

            form.addEventListener('submit', onSubmit, { once: true });
        });
    }

    async renderPage(pageNum, container, isFullEditor = false) {
        return this._renderPageInternal(this.pdfDoc, pageNum, container, isFullEditor);
    }

    // Render current page and next page together (for smoother scrolling)
    async renderCurrentPage(container, isFullEditor = false) {
        this.container = container;
        this.isFullEditor = isFullEditor;
        container.innerHTML = '';

        // Render current page
        await this._renderPageInternal(this.pdfDoc, this.currentPageNum, container, isFullEditor);

        // Also render next page if it exists (for smooth scrolling)
        if (this.currentPageNum < this.pdfDoc.numPages) {
            await this._renderPageInternal(this.pdfDoc, this.currentPageNum + 1, container, isFullEditor);
        }

        this.updateZoomDisplay();
        this.updatePageIndicator();
        eventBus.emit('page-changed', this.currentPageNum);
    }

    // Render page with specific scale
    async _renderPageWithScale(pdfDoc, pageNum, container, scale) {
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale: scale });

        const pageContainer = document.createElement('div');
        pageContainer.className = 'pdf-page-container';
        pageContainer.style.width = `${viewport.width}px`;
        pageContainer.style.height = `${viewport.height}px`;
        pageContainer.dataset.pageNum = pageNum;
        pageContainer.style.boxShadow = '0 4px 20px rgba(0,0,0,0.15)';
        pageContainer.style.background = 'white';

        const canvas = document.createElement('canvas');

        // High-DPI rendering
        const outputScale = this.pixelRatio;
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        pageContainer.appendChild(canvas);
        container.appendChild(pageContainer);

        const ctx = canvas.getContext('2d');
        ctx.scale(outputScale, outputScale);

        await page.render({
            canvasContext: ctx,
            viewport: viewport
        }).promise;

        // Emit event that page rendered
        eventBus.emit('page-rendered', {
            pageNum,
            pageContainer,
            viewport,
            scale: scale,
            pdfPage: page
        });
    }

    // Navigate to specific page
    async goToPage(pageNum) {
        if (!this.pdfDoc || pageNum < 1 || pageNum > this.pdfDoc.numPages) return;
        if (pageNum === this.currentPageNum) return; // Already on this page

        this.currentPageNum = pageNum;
        if (this.container) {
            eventBus.emit('before-rerender');
            await this.renderCurrentPage(this.container, this.isFullEditor);
            eventBus.emit('after-rerender');
        }
    }

    nextPage() {
        this.goToPage(this.currentPageNum + 1);
    }

    prevPage() {
        this.goToPage(this.currentPageNum - 1);
    }

    getTotalPages() {
        return this.pdfDoc?.numPages || 0;
    }

    getCurrentPage() {
        return this.currentPageNum;
    }

    updatePageIndicator() {
        const indicator = document.getElementById('pageIndicator');
        if (indicator && this.pdfDoc) {
            indicator.textContent = `${this.currentPageNum} / ${this.pdfDoc.numPages}`;
        }
    }

    // Render all pages (for tile/preview mode)
    async render(container, isFullEditor = false) {
        this.container = container;
        this.isFullEditor = isFullEditor;
        container.innerHTML = '';

        for (let i = 1; i <= this.pdfDoc.numPages; i++) {
            await this._renderPageInternal(this.pdfDoc, i, container, isFullEditor);
        }

        this.updateZoomDisplay();
    }

    async _renderPageInternal(pdfDoc, pageNum, container, isFullEditor) {
        const page = await pdfDoc.getPage(pageNum);

        // Calculate scale based on zoom level
        const baseScale = this.scale * (this.zoomLevel / 100);
        const viewport = page.getViewport({ scale: baseScale });

        const pageContainer = document.createElement('div');
        pageContainer.className = 'pdf-page-container';
        pageContainer.style.width = `${viewport.width}px`;
        pageContainer.style.height = `${viewport.height}px`;
        pageContainer.dataset.pageNum = pageNum;

        if (isFullEditor) {
            pageContainer.style.marginBottom = '20px';
            pageContainer.style.boxShadow = '0 2px 5px rgba(0,0,0,0.1)';
        }

        const canvas = document.createElement('canvas');

        // High-DPI rendering: canvas is larger than CSS size
        const outputScale = this.pixelRatio;
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        pageContainer.appendChild(canvas);
        container.appendChild(pageContainer);

        const ctx = canvas.getContext('2d');
        ctx.scale(outputScale, outputScale);

        const renderContext = {
            canvasContext: ctx,
            viewport: viewport
        };
        await page.render(renderContext).promise;

        // Emit event that page rendered
        eventBus.emit('page-rendered', {
            pageNum,
            pageContainer,
            viewport,
            scale: baseScale,
            pdfPage: page
        });
    }

    // Zoom In
    zoomIn() {
        if (this.zoomLevel < this.maxZoom) {
            this.zoomLevel = Math.min(this.maxZoom, this.zoomLevel + this.zoomStep);
            this.rerender();
        }
    }

    // Zoom Out
    zoomOut() {
        if (this.zoomLevel > this.minZoom) {
            this.zoomLevel = Math.max(this.minZoom, this.zoomLevel - this.zoomStep);
            this.rerender();
        }
    }

    // Set specific zoom level
    setZoom(level) {
        this.zoomLevel = Math.max(this.minZoom, Math.min(this.maxZoom, level));
        this.rerender();
    }

    // Re-render with current zoom
    async rerender() {
        if (this.container && this.pdfDoc) {
            // Emit event before re-render so features can save state
            eventBus.emit('before-rerender');

            await this.render(this.container, this.isFullEditor);

            // Emit event after re-render so features can restore state
            eventBus.emit('after-rerender');
        }
        this.updateZoomDisplay();
    }

    // Update zoom display in UI
    updateZoomDisplay() {
        const zoomDisplay = document.getElementById('zoomLevel');
        if (zoomDisplay) {
            zoomDisplay.textContent = `${this.zoomLevel}%`;
        }
    }

    async renderThumbnails(sidebar) {
        sidebar.innerHTML = '';
        const pixelRatio = window.devicePixelRatio || 1;

        for (let i = 1; i <= this.pdfDoc.numPages; i++) {
            const page = await this.pdfDoc.getPage(i);
            // Use higher scale for crisp rendering, then CSS will display smaller
            const displayScale = 0.2; // Visual size
            const renderScale = displayScale * pixelRatio; // High-DPI multiplier
            const viewport = page.getViewport({ scale: renderScale });
            const displayViewport = page.getViewport({ scale: displayScale });

            const thumbContainer = document.createElement('div');
            thumbContainer.className = 'thumbnail-page';
            if (i === this.currentPageNum) thumbContainer.classList.add('active');
            thumbContainer.dataset.pageNum = i;

            // Canvas wrapper for better layout control
            const canvasWrapper = document.createElement('div');
            canvasWrapper.className = 'thumbnail-canvas-wrapper';
            canvasWrapper.style.cssText = 'background: white; box-shadow: 0 1px 4px rgba(0,0,0,0.12); border: 1px solid #ddd; border-radius: 2px;';

            const canvas = document.createElement('canvas');
            // Render at high resolution
            canvas.width = Math.floor(viewport.width);
            canvas.height = Math.floor(viewport.height);
            // Display at smaller size for crisp appearance
            canvas.style.width = `${displayViewport.width}px`;
            canvas.style.height = `${displayViewport.height}px`;
            canvas.style.display = 'block';

            canvasWrapper.appendChild(canvas);
            thumbContainer.appendChild(canvasWrapper);

            // Page number label BELOW the thumbnail
            const pageLabel = document.createElement('div');
            pageLabel.className = 'thumbnail-page-label';
            pageLabel.textContent = `${i}`;
            thumbContainer.appendChild(pageLabel);

            sidebar.appendChild(thumbContainer);

            const ctx = canvas.getContext('2d');
            await page.render({
                canvasContext: ctx,
                viewport: viewport
            }).promise;

            thumbContainer.addEventListener('click', () => {
                eventBus.emit('thumbnail-clicked', i);
                sidebar.querySelectorAll('.thumbnail-page').forEach(t => t.classList.remove('active'));
                thumbContainer.classList.add('active');
            });
        }
    }

    getZoomLevel() {
        return this.zoomLevel;
    }

    getScale() {
        return this.scale * (this.zoomLevel / 100);
    }


}

export const viewer = new Viewer();
