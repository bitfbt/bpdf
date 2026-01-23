
import * as pdfjsLib from '/lib/pdfjs/pdf.min.mjs';
pdfjsLib.GlobalWorkerOptions.workerSrc = '/lib/pdfjs/pdf.worker.min.mjs';

class ComparePdfPage {
    constructor() {
        this.fileLeft = null;
        this.fileRight = null;

        // UI Inputs
        this.dropZoneLeft = document.getElementById('dropZoneLeft');
        this.dropZoneRight = document.getElementById('dropZoneRight');
        this.inputLeft = document.getElementById('fileInputLeft');
        this.inputRight = document.getElementById('fileInputRight');
        this.statusLeft = document.getElementById('statusLeft');
        this.statusRight = document.getElementById('statusRight');
        this.nameLeft = document.getElementById('fileNameLeft');
        this.nameRight = document.getElementById('fileNameRight');
        this.compareBtn = document.getElementById('compareBtn');
        this.syncCheck = document.getElementById('syncScrollCheck');

        // Results UI
        this.resultsContainer = document.getElementById('resultsContainer');
        this.loadingOverlay = document.getElementById('loadingOverlay');

        // Containers for dynamically added pages
        this.containerLeft = document.getElementById('containerLeft');
        this.containerRight = document.getElementById('containerRight');

        // We will store page-overlays here to access them later by page index
        this.overlaysLeft = [];
        this.overlaysRight = [];

        this.bindEvents();
    }

    bindEvents() {
        // Dropzone Left
        this.setupDropZone(this.dropZoneLeft, this.inputLeft, (file) => {
            this.fileLeft = file;
            this.updateStatus(this.statusLeft, this.nameLeft, file, this.dropZoneLeft);
            this.checkReady();
        });

        // Dropzone Right
        this.setupDropZone(this.dropZoneRight, this.inputRight, (file) => {
            this.fileRight = file;
            this.updateStatus(this.statusRight, this.nameRight, file, this.dropZoneRight);
            this.checkReady();
        });

        this.compareBtn.addEventListener('click', () => this.runComparison());

        // Synchronized Scrolling
        let isSyncingLeft = false;
        let isSyncingRight = false;

        this.containerLeft.addEventListener('scroll', () => {
            if (!this.syncCheck || !this.syncCheck.checked) return;

            if (!isSyncingLeft) {
                isSyncingRight = true;
                this.containerRight.scrollTop = this.containerLeft.scrollTop;
                this.containerRight.scrollLeft = this.containerLeft.scrollLeft;
            }
            isSyncingLeft = false;
        });

        this.containerRight.addEventListener('scroll', () => {
            if (!this.syncCheck || !this.syncCheck.checked) return;

            if (!isSyncingRight) {
                isSyncingLeft = true;
                this.containerLeft.scrollTop = this.containerRight.scrollTop;
                this.containerLeft.scrollLeft = this.containerRight.scrollLeft;
            }
            isSyncingRight = false;
        });
    }

    setupDropZone(zone, input, callback) {
        zone.addEventListener('click', () => input.click());
        input.addEventListener('change', (e) => {
            if (e.target.files && e.target.files[0]) callback(e.target.files[0]);
        });
        zone.addEventListener('dragover', (e) => {
            e.preventDefault();
            zone.style.background = '#e8f4ff';
        });
        zone.addEventListener('dragleave', () => {
            zone.style.background = '';
        });
        zone.addEventListener('drop', (e) => {
            e.preventDefault();
            zone.style.background = '';
            if (e.dataTransfer.files[0]) callback(e.dataTransfer.files[0]);
        });
    }

    updateStatus(statusEl, nameEl, file, zone) {
        statusEl.textContent = 'File Selected';
        statusEl.style.color = '#4CAF50';
        nameEl.textContent = file.name;
        zone.classList.add('has-file');
    }

    checkReady() {
        if (this.fileLeft && this.fileRight) {
            this.compareBtn.disabled = false;
        }
    }

    async runComparison() {
        if (!this.fileLeft || !this.fileRight) return;
        this.loadingOverlay.style.display = 'flex';

        // We must show the container to measure its width correctly
        this.resultsContainer.style.display = 'block';
        this.resultsContainer.style.opacity = '0'; // Hide visually until ready

        // Clear previous results
        this.containerLeft.innerHTML = '';
        this.containerRight.innerHTML = '';
        this.overlaysLeft = [];
        this.overlaysRight = [];

        try {
            // 1. Load PDFs
            const docLeft = await this.loadDoc(this.fileLeft);
            const docRight = await this.loadDoc(this.fileRight);

            // Assume page count matches or take max?
            // For diffing, we usually need to process all pages.
            // Text diff doesn't care about pages, but highlights do.

            const numPages = Math.max(docLeft.numPages, docRight.numPages);

            // Calculate scale to fit container width
            // We load page 1 just to check dimensions
            const p1 = await docLeft.getPage(1);
            const vp1 = p1.getViewport({ scale: 1.0 });

            // Robust width calculation: 50% of screen minus (40px padding + 20px scrollbar + 20px safety) = 80px
            const containerW = (window.innerWidth / 2) - 80;
            const scale = containerW / vp1.width;



            let allItemsLeft = [];
            let allItemsRight = [];

            // 2. Render All Pages & Extract Text
            for (let i = 1; i <= numPages; i++) {
                // Left Doc
                if (i <= docLeft.numPages) {
                    const page = await docLeft.getPage(i);
                    const vp = page.getViewport({ scale });
                    const { overlay } = this.createPageElements(this.containerLeft, i, vp);
                    this.overlaysLeft[i] = overlay;

                    // Render (async but we await to manage memory/order)
                    await this.renderPageToCanvas(page, overlay.previousElementSibling, vp);

                    // Extract Text
                    const items = await this.extractTextItems(page, vp, i);
                    allItemsLeft = allItemsLeft.concat(items);
                }

                // Right Doc
                if (i <= docRight.numPages) {
                    const page = await docRight.getPage(i);
                    const vp = page.getViewport({ scale });
                    const { overlay } = this.createPageElements(this.containerRight, i, vp);
                    this.overlaysRight[i] = overlay;

                    await this.renderPageToCanvas(page, overlay.previousElementSibling, vp);

                    const items = await this.extractTextItems(page, vp, i);
                    allItemsRight = allItemsRight.concat(items);
                }
            }

            // 3. Construct Strings for Diffing
            const textLeft = allItemsLeft.map(i => i.str).join(' ');
            const textRight = allItemsRight.map(i => i.str).join(' ');

            // 4. Run Diff
            const diffLib = window.Diff || window.JsDiff;
            if (!diffLib) throw new Error('Diff library not loaded.');
            const diff = diffLib.diffWords(textLeft, textRight);

            // 5. Map Diff back to Visuals
            this.highlightChanges(diff, allItemsLeft, allItemsRight);

            // Show results
            this.resultsContainer.style.opacity = '1';
            setTimeout(() => {
                this.resultsContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 100);

        } catch (error) {
            console.error(error);
            alert('Comparison Error: ' + error.message);
        } finally {
            this.loadingOverlay.style.display = 'none';
        }
    }

    createPageElements(container, pageNum, viewport) {
        // Wrapper for page to add spacing
        const pageWrapper = document.createElement('div');
        pageWrapper.style.position = 'relative';
        pageWrapper.style.marginBottom = '20px';
        pageWrapper.style.boxShadow = '0 2px 5px rgba(0,0,0,0.1)';

        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.style.display = 'block';
        canvas.style.background = 'white';

        const overlay = document.createElement('div');
        overlay.className = 'highlight-overlay';
        overlay.style.width = viewport.width + 'px';
        overlay.style.height = viewport.height + 'px';
        overlay.style.position = 'absolute';
        overlay.style.top = '0';
        overlay.style.left = '0';
        overlay.style.pointerEvents = 'none';

        pageWrapper.appendChild(canvas);
        pageWrapper.appendChild(overlay);
        container.appendChild(pageWrapper);

        return { canvas, overlay };
    }

    async loadDoc(file) {
        const buffer = await file.arrayBuffer();
        return pdfjsLib.getDocument({ data: buffer }).promise;
    }

    async renderPageToCanvas(page, canvas, viewport) {
        const ctx = canvas.getContext('2d');
        await page.render({ canvasContext: ctx, viewport }).promise;
    }

    async extractTextItems(page, viewport, pageIndex) {
        const textContent = await page.getTextContent();
        return textContent.items.map(item => {
            const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
            const fontSize = Math.sqrt(tx[0] * tx[0] + tx[1] * tx[1]);

            return {
                str: item.str,
                pageIndex: pageIndex, // Track which page this item is on
                x: tx[4],
                y: tx[5] - fontSize,
                w: item.width * (viewport.scale),
                h: fontSize
            };
        });
    }

    highlightChanges(diff, itemsLeft, itemsRight) {
        let leftIdx = 0;
        let rightIdx = 0;

        diff.forEach(part => {
            if (part.removed) {
                this.highlightRange(this.overlaysLeft, itemsLeft, leftIdx, part.value, '#ff0000');
                leftIdx = this.advanceCursor(itemsLeft, leftIdx, part.value);
            } else if (part.added) {
                this.highlightRange(this.overlaysRight, itemsRight, rightIdx, part.value, '#00ff00');
                rightIdx = this.advanceCursor(itemsRight, rightIdx, part.value);
            } else {
                leftIdx = this.advanceCursor(itemsLeft, leftIdx, part.value);
                rightIdx = this.advanceCursor(itemsRight, rightIdx, part.value);
            }
        });
    }

    highlightRange(overlaysArray, items, startIndex, text, color) {
        if (startIndex >= items.length) return;

        const words = text.split(/\s+/).filter(w => w.length > 0);
        let currentIndex = startIndex;

        words.forEach(word => {
            if (currentIndex < items.length) {
                const item = items[currentIndex];

                // Find correct overlay for this page
                const overlay = overlaysArray[item.pageIndex];
                if (overlay) {
                    const div = document.createElement('div');
                    div.className = 'highlight-rect';
                    div.style.left = item.x + 'px';
                    div.style.top = item.y + 'px';
                    div.style.width = (item.w || 10) + 'px';
                    div.style.height = item.h + 'px';
                    div.style.backgroundColor = color;
                    overlay.appendChild(div);
                }

                currentIndex++;
            }
        });
    }

    advanceCursor(items, currentIndex, text) {
        const words = text.split(/\s+/).filter(w => w.length > 0);
        return currentIndex + words.length;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new ComparePdfPage();
});
