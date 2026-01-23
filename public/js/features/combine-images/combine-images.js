/**
 * Combine Images to PDF Feature
 * Client-side only using pdf-lib for privacy and performance
 */

export class CombineImagesFeature {
    constructor() {
        this.uploadZone = document.getElementById('uploadZone');
        this.fileInput = document.getElementById('fileInput');
        this.imagesGrid = document.getElementById('imagesGrid');
        this.imageCount = document.getElementById('imageCount');
        this.createBtn = document.getElementById('createBtn');
        this.pageSizeSelect = document.getElementById('pageSize');
        this.imagePositionSelect = document.getElementById('imagePosition');

        this.images = []; // Array of { file: File, dataUrl: string, name: string }
        this.draggedItem = null;

        this.bindEvents();
    }

    bindEvents() {
        // Upload zone click
        this.uploadZone?.addEventListener('click', () => this.fileInput?.click());

        // File input change
        this.fileInput?.addEventListener('change', (e) => this.handleFileSelect(e));

        // Drag and drop on upload zone
        this.uploadZone?.addEventListener('dragover', (e) => {
            e.preventDefault();
            this.uploadZone.classList.add('dragover');
        });

        this.uploadZone?.addEventListener('dragleave', () => {
            this.uploadZone.classList.remove('dragover');
        });

        this.uploadZone?.addEventListener('drop', (e) => {
            e.preventDefault();
            this.uploadZone.classList.remove('dragover');
            this.handleFileSelect({ target: { files: e.dataTransfer.files } });
        });

        // Create PDF button
        this.createBtn?.addEventListener('click', () => this.createPdf());
    }

    async handleFileSelect(e) {
        const files = Array.from(e.target.files || []);

        // Filter to images only
        const imageFiles = files.filter(file => file.type.startsWith('image/'));

        if (imageFiles.length === 0) {
            alert('Please select image files (PNG, JPG, GIF, WEBP)');
            return;
        }

        // Process each image
        for (const file of imageFiles) {
            const dataUrl = await this.readFileAsDataUrl(file);
            this.images.push({
                file: file,
                dataUrl: dataUrl,
                name: file.name
            });
        }

        this.updateGrid();

        // Reset file input
        if (this.fileInput) this.fileInput.value = '';
    }

    readFileAsDataUrl(file) {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.readAsDataURL(file);
        });
    }

    updateGrid() {
        if (!this.imagesGrid) return;

        // Update count
        const count = this.images.length;
        if (this.imageCount) {
            this.imageCount.textContent = `${count} image${count !== 1 ? 's' : ''}`;
        }

        // Enable/disable create button
        if (this.createBtn) {
            this.createBtn.disabled = count === 0;
        }

        // Show empty state or images
        if (count === 0) {
            this.imagesGrid.innerHTML = `
                <div class="empty-state">
                    <div class="icon">🖼️</div>
                    <p>No images added yet</p>
                </div>
            `;
            return;
        }

        // Render image grid
        this.imagesGrid.innerHTML = this.images.map((img, index) => `
            <div class="image-item" draggable="true" data-index="${index}">
                <div class="order-badge">${index + 1}</div>
                <button class="remove-btn" data-index="${index}">×</button>
                <div class="preview">
                    <img src="${img.dataUrl}" alt="${img.name}">
                </div>
                <div class="name" title="${img.name}">${img.name}</div>
            </div>
        `).join('');

        // Bind drag-and-drop reordering
        this.bindDragEvents();

        // Bind remove buttons
        this.imagesGrid.querySelectorAll('.remove-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(btn.dataset.index);
                this.images.splice(index, 1);
                this.updateGrid();
            });
        });
    }

    bindDragEvents() {
        this.imagesGrid.querySelectorAll('.image-item').forEach(item => {
            item.addEventListener('dragstart', (e) => {
                this.draggedItem = item;
                item.classList.add('dragging');
            });

            item.addEventListener('dragend', () => {
                item.classList.remove('dragging');
                this.draggedItem = null;
            });

            item.addEventListener('dragover', (e) => {
                e.preventDefault();
                if (this.draggedItem && this.draggedItem !== item) {
                    item.classList.add('dragover');
                }
            });

            item.addEventListener('dragleave', () => {
                item.classList.remove('dragover');
            });

            item.addEventListener('drop', (e) => {
                e.preventDefault();
                item.classList.remove('dragover');

                if (this.draggedItem && this.draggedItem !== item) {
                    const fromIndex = parseInt(this.draggedItem.dataset.index);
                    const toIndex = parseInt(item.dataset.index);

                    // Reorder array
                    const [moved] = this.images.splice(fromIndex, 1);
                    this.images.splice(toIndex, 0, moved);

                    this.updateGrid();
                }
            });
        });
    }

    async createPdf() {
        if (this.images.length === 0) {
            alert('Please add at least one image');
            return;
        }

        this.createBtn.disabled = true;
        this.createBtn.textContent = 'Creating PDF...';

        try {
            const { PDFDocument } = PDFLib;
            const pdfDoc = await PDFDocument.create();

            const pageSize = this.pageSizeSelect?.value || 'fit';
            const imagePosition = this.imagePositionSelect?.value || 'center';

            // Page dimensions in points (72 points = 1 inch)
            const pageSizes = {
                a4: { width: 595.28, height: 841.89 },
                letter: { width: 612, height: 792 }
            };

            for (const img of this.images) {
                // Load image into pdf-lib
                let embeddedImage;
                try {
                    if (img.dataUrl.startsWith('data:image/png')) {
                        embeddedImage = await pdfDoc.embedPng(img.dataUrl);
                    } else if (img.dataUrl.startsWith('data:image/jpeg') || img.dataUrl.startsWith('data:image/jpg')) {
                        embeddedImage = await pdfDoc.embedJpg(img.dataUrl);
                    } else {
                        // Convert other formats to PNG via canvas
                        const pngDataUrl = await this.convertToPng(img.dataUrl);
                        embeddedImage = await pdfDoc.embedPng(pngDataUrl);
                    }
                } catch (err) {
                    console.warn(`Could not embed image ${img.name}:`, err);
                    continue;
                }

                const imgWidth = embeddedImage.width;
                const imgHeight = embeddedImage.height;

                // Determine page dimensions
                let pageWidth, pageHeight;
                if (pageSize === 'fit') {
                    pageWidth = imgWidth;
                    pageHeight = imgHeight;
                } else {
                    const size = pageSizes[pageSize];
                    pageWidth = size.width;
                    pageHeight = size.height;
                }

                const page = pdfDoc.addPage([pageWidth, pageHeight]);

                // Calculate image placement
                let drawWidth, drawHeight, drawX, drawY;

                if (pageSize === 'fit' || imagePosition === 'center') {
                    // For fit-to-image or center: use original size, centered
                    if (pageSize === 'fit') {
                        drawWidth = imgWidth;
                        drawHeight = imgHeight;
                        drawX = 0;
                        drawY = 0;
                    } else {
                        // Center on fixed page
                        const scale = Math.min(
                            (pageWidth - 40) / imgWidth,
                            (pageHeight - 40) / imgHeight,
                            1 // Don't upscale
                        );
                        drawWidth = imgWidth * scale;
                        drawHeight = imgHeight * scale;
                        drawX = (pageWidth - drawWidth) / 2;
                        drawY = (pageHeight - drawHeight) / 2;
                    }
                } else if (imagePosition === 'fill') {
                    // Fill: scale to cover entire page (may crop visually)
                    const scale = Math.max(pageWidth / imgWidth, pageHeight / imgHeight);
                    drawWidth = imgWidth * scale;
                    drawHeight = imgHeight * scale;
                    drawX = (pageWidth - drawWidth) / 2;
                    drawY = (pageHeight - drawHeight) / 2;
                } else { // fit
                    // Fit: scale to fit within page with margins
                    const margin = 36; // 0.5 inch
                    const scale = Math.min(
                        (pageWidth - margin * 2) / imgWidth,
                        (pageHeight - margin * 2) / imgHeight
                    );
                    drawWidth = imgWidth * scale;
                    drawHeight = imgHeight * scale;
                    drawX = (pageWidth - drawWidth) / 2;
                    drawY = (pageHeight - drawHeight) / 2;
                }

                page.drawImage(embeddedImage, {
                    x: drawX,
                    y: drawY,
                    width: drawWidth,
                    height: drawHeight
                });
            }

            // Save and download
            const pdfBytes = await pdfDoc.save();
            const blob = new Blob([pdfBytes], { type: 'application/pdf' });
            const url = URL.createObjectURL(blob);

            const link = document.createElement('a');
            link.href = url;
            link.download = 'combined-images.pdf';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);

            console.log('CombineImages: PDF created successfully with', this.images.length, 'images');

        } catch (error) {
            console.error('CombineImages: Error creating PDF:', error);
            alert('Failed to create PDF: ' + error.message);
        } finally {
            this.createBtn.disabled = false;
            this.createBtn.textContent = 'Create PDF';
        }
    }

    /**
     * Convert image (GIF, WEBP, etc.) to PNG via canvas
     */
    convertToPng(dataUrl) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0);
                resolve(canvas.toDataURL('image/png'));
            };
            img.onerror = reject;
            img.src = dataUrl;
        });
    }
}
