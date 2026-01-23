import { eventBus } from '../../core/events.js';
import { documentManager } from '../../core/document-manager.js';

export class MergePdfFeature {
    constructor() {
        this.modal = document.getElementById('mergeModal');
        this.fileList = document.getElementById('mergeFileList');
        this.dropZone = document.getElementById('mergeDropZone');
        this.fileInput = document.getElementById('mergeFileInput');
        this.mergeBtn = document.getElementById('doMergeBtn');
        this.closeBtn = document.getElementById('closeMergeModal');

        this.files = []; // Array of { file: File, thumbnail: string (data URL), name: string }
        this.draggedItem = null;

        this.bindEvents();
    }

    bindEvents() {
        // Open modal from main menu
        const mergeTile = document.getElementById('mergePdfTile');
        if (mergeTile) {
            mergeTile.addEventListener('click', () => this.showModal());
        }

        // Close modal
        this.closeBtn?.addEventListener('click', () => this.hideModal());
        this.modal?.addEventListener('click', (e) => {
            if (e.target === this.modal) this.hideModal();
        });

        // File input
        this.dropZone?.addEventListener('click', () => this.fileInput?.click());
        this.fileInput?.addEventListener('change', (e) => this.handleFileSelect(e));

        // Drag and drop for adding files
        this.dropZone?.addEventListener('dragover', (e) => {
            e.preventDefault();
            this.dropZone.classList.add('dragover');
        });
        this.dropZone?.addEventListener('dragleave', () => {
            this.dropZone.classList.remove('dragover');
        });
        this.dropZone?.addEventListener('drop', (e) => {
            e.preventDefault();
            this.dropZone.classList.remove('dragover');
            this.handleFileSelect({ target: { files: e.dataTransfer.files } });
        });

        // Merge button
        this.mergeBtn?.addEventListener('click', () => this.doMerge());
    }

    async showModal() {
        this.files = [];

        // If there's a currently loaded PDF, add it first
        if (documentManager.currentPDFBytes && documentManager.originalFilename) {
            const blob = new Blob([documentManager.currentPDFBytes], { type: 'application/pdf' });
            const file = new File([blob], documentManager.originalFilename, { type: 'application/pdf' });

            // Generate thumbnail for the current PDF
            const thumbnail = await this.generateThumbnail(file);
            this.files.push({
                file: file,
                thumbnail: thumbnail,
                name: file.name
            });
        }

        this.updateFileList();
        this.modal?.classList.remove('hidden');
    }

    hideModal() {
        this.modal?.classList.add('hidden');
    }

    async handleFileSelect(e) {
        const newFiles = Array.from(e.target.files || []);

        for (const file of newFiles) {
            const thumbnail = await this.generateThumbnail(file);
            this.files.push({
                file: file,
                thumbnail: thumbnail,
                name: file.name
            });
        }

        this.updateFileList();
        if (this.fileInput) this.fileInput.value = '';
    }

    async generateThumbnail(file) {
        const ext = this.getExtension(file.name).toLowerCase();

        // For images, use the image itself
        if (['png', 'jpg', 'jpeg', 'gif'].includes(ext)) {
            return new Promise((resolve) => {
                const reader = new FileReader();
                reader.onload = (e) => resolve(e.target.result);
                reader.readAsDataURL(file);
            });
        }

        // For PDFs, render first page as thumbnail
        if (ext === 'pdf') {
            try {
                const arrayBuffer = await file.arrayBuffer();
                const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
                const page = await pdf.getPage(1);
                const viewport = page.getViewport({ scale: 0.3 });

                const canvas = document.createElement('canvas');
                canvas.width = viewport.width;
                canvas.height = viewport.height;
                const ctx = canvas.getContext('2d');

                await page.render({ canvasContext: ctx, viewport: viewport }).promise;
                return canvas.toDataURL('image/png');
            } catch (error) {
                console.warn('Could not generate PDF thumbnail:', error);
                return null;
            }
        }

        // For TXT, return null (will show icon)
        return null;
    }

    updateFileList() {
        if (!this.fileList) return;

        if (this.files.length === 0) {
            this.fileList.innerHTML = '<p class="empty-message" style="text-align: center; color: #999; padding: 20px;">No files added yet. Add the PDF you want to merge with first.</p>';
            return;
        }

        this.fileList.innerHTML = `
            <div class="merge-thumbnails" style="
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
                gap: 16px;
                padding: 10px;
            ">
                ${this.files.map((item, index) => `
                    <div class="merge-thumb-item" draggable="true" data-index="${index}" style="
                        position: relative;
                        background: white;
                        border: 2px solid #e0e0e0;
                        border-radius: 8px;
                        padding: 8px;
                        cursor: grab;
                        transition: all 0.2s;
                        text-align: center;
                    ">
                        <div class="thumb-preview" style="
                            width: 100%;
                            height: 100px;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            background: #f5f5f5;
                            border-radius: 4px;
                            margin-bottom: 8px;
                            overflow: hidden;
                        ">
                            ${item.thumbnail
                ? `<img src="${item.thumbnail}" style="max-width: 100%; max-height: 100%; object-fit: contain;">`
                : `<span style="font-size: 36px;">${this.getFileIcon(item.name)}</span>`
            }
                        </div>
                        <div class="thumb-name" style="
                            font-size: 11px;
                            color: #666;
                            overflow: hidden;
                            text-overflow: ellipsis;
                            white-space: nowrap;
                            padding: 0 4px;
                        " title="${item.name}">${item.name}</div>
                        <div class="thumb-order" style="
                            position: absolute;
                            top: -8px;
                            left: -8px;
                            width: 24px;
                            height: 24px;
                            background: #0096fd;
                            color: white;
                            border-radius: 50%;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            font-size: 12px;
                            font-weight: bold;
                        ">${index + 1}</div>
                        <button class="thumb-remove" data-index="${index}" style="
                            position: absolute;
                            top: -8px;
                            right: -8px;
                            width: 24px;
                            height: 24px;
                            background: #ff4444;
                            color: white;
                            border: none;
                            border-radius: 50%;
                            cursor: pointer;
                            font-size: 14px;
                            line-height: 1;
                        ">×</button>
                    </div>
                `).join('')}
            </div>
        `;

        // Add drag-and-drop reordering
        this.fileList.querySelectorAll('.merge-thumb-item').forEach(item => {
            item.addEventListener('dragstart', (e) => {
                this.draggedItem = item;
                item.style.opacity = '0.5';
            });

            item.addEventListener('dragend', () => {
                item.style.opacity = '1';
                this.draggedItem = null;
            });

            item.addEventListener('dragover', (e) => {
                e.preventDefault();
                item.style.borderColor = '#0096fd';
            });

            item.addEventListener('dragleave', () => {
                item.style.borderColor = '#e0e0e0';
            });

            item.addEventListener('drop', (e) => {
                e.preventDefault();
                item.style.borderColor = '#e0e0e0';

                if (this.draggedItem && this.draggedItem !== item) {
                    const fromIndex = parseInt(this.draggedItem.dataset.index);
                    const toIndex = parseInt(item.dataset.index);

                    // Reorder array
                    const [moved] = this.files.splice(fromIndex, 1);
                    this.files.splice(toIndex, 0, moved);

                    this.updateFileList();
                }
            });
        });

        // Add remove handlers
        this.fileList.querySelectorAll('.thumb-remove').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(btn.dataset.index);
                this.files.splice(index, 1);
                this.updateFileList();
            });
        });
    }

    getFileIcon(filename) {
        const ext = this.getExtension(filename).toLowerCase();
        const icons = {
            'pdf': '📄',
            'png': '🖼️',
            'jpg': '🖼️',
            'jpeg': '🖼️',
            'gif': '🖼️',
            'txt': '📝',
        };
        return icons[ext] || '📁';
    }

    getExtension(filename) {
        const parts = filename.split('.');
        return parts.length > 1 ? parts[parts.length - 1] : '';
    }

    formatSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }

    async doMerge() {
        if (this.files.length === 0) {
            alert('Please add at least one file to merge');
            return;
        }

        if (this.files.length === 1) {
            alert('Please add at least 2 files to merge');
            return;
        }

        this.mergeBtn.disabled = true;
        this.mergeBtn.textContent = 'Merging...';

        try {
            const formData = new FormData();
            this.files.forEach(item => {
                formData.append('files', item.file);
            });

            const response = await fetch('/api/merge', {
                method: 'POST',
                body: formData,
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.message || 'Merge failed');
            }

            // Download the merged PDF
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'merged.pdf';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            this.hideModal();
        } catch (error) {
            console.error('Merge error:', error);
            alert('Failed to merge: ' + error.message);
        } finally {
            this.mergeBtn.disabled = false;
            this.mergeBtn.textContent = 'Merge Files';
        }
    }
}

export const mergePdfFeature = new MergePdfFeature();
