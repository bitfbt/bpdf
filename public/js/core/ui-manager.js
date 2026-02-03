import { eventBus } from './events.js';

export class UIManager {
    constructor() {
        // Elements
        this.fileInput = document.getElementById('fileInput');
        this.chooseFileBtn = document.getElementById('chooseFileBtn');
        this.dropZone = document.getElementById('dropZone');

        this.heroSection = document.getElementById('heroSection');
        this.heroSection = document.getElementById('heroSection');
        this.fullEditorSection = document.getElementById('fullEditorSection');

        this.editorContainer = document.getElementById('editor-container');
        this.feMainCanvas = document.getElementById('feMainCanvas');
        this.feSidebar = document.getElementById('feSidebar');

        this.backBtn = document.getElementById('backBtn'); // Editor Back
        this.feBackBtn = document.getElementById('feBackBtn'); // Full Editor Back
        this.saveBtn = document.getElementById('saveBtn');

        this.editPdfTile = document.getElementById('editPdfTile');

        this.mainHeader = document.querySelector('.main-header');

        this.bindEvents();
    }

    bindEvents() {
        // File Upload - chooseFileBtn is optional, dropZone click works instead
        if (this.chooseFileBtn) {
            this.chooseFileBtn.addEventListener('click', () => this.fileInput.click());
        }
        if (this.fileInput) {
            this.fileInput.addEventListener('change', (e) => this.handleFile(e.target.files));
        }

        // DnD + Click to upload
        if (this.dropZone) {
            this.dropZone.addEventListener('click', () => this.fileInput && this.fileInput.click());
            this.dropZone.addEventListener('dragover', (e) => {
                e.preventDefault();
                this.dropZone.classList.add('dragover');
            });
            this.dropZone.addEventListener('dragleave', (e) => {
                e.preventDefault();
                this.dropZone.classList.remove('dragover');
            });
            this.dropZone.addEventListener('drop', (e) => {
                e.preventDefault();
                this.dropZone.classList.remove('dragover');
                if (e.dataTransfer.files.length) this.handleFile(e.dataTransfer.files);
            });
        }

        // Navigation
        if (this.backBtn) this.backBtn.addEventListener('click', () => this.showHero());

        // Full Editor Back -> Hero
        if (this.feBackBtn) this.feBackBtn.addEventListener('click', () => this.showHero());

        // Features


        // Listen for features to show/hide sidebars if needed
        eventBus.on('feature-selected', (feature) => {
            // For Edit PDF, we show the property sidebar (handled by feature itself mostly, but we can enforce)
            // Actually, the feature toggles the sidebar's .hidden class. 
            // But UI Manager should probably ensure it's reset when leaving full editor.
        });

        // Save
        // Save (Intermediate editor save button - removed, but checking just in case)
        if (this.saveBtn) {
            this.saveBtn.addEventListener('click', () => {
                eventBus.emit('save-triggered');
            });
        }

        // Full Editor Save
        this.feSaveBtn = document.getElementById('feSaveBtn');
        if (this.feSaveBtn) {
            this.feSaveBtn.addEventListener('click', () => {
                const btn = this.feSaveBtn;
                const originalText = btn.innerHTML;

                // Show Loading State
                btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';
                btn.disabled = true;
                btn.style.cursor = 'wait';

                // Wait 500ms to ensure any pending text edits (blur events) complete
                setTimeout(() => {
                    eventBus.emit('save-triggered');

                    // Reset button state after a short delay (enough for download to start)
                    setTimeout(() => {
                        btn.innerHTML = originalText;
                        btn.disabled = false;
                        btn.style.cursor = 'pointer';
                    }, 3000);
                }, 500);
            });
        }

        // Revert
        this.feRevertBtn = document.getElementById('feRevertBtn');
        if (this.feRevertBtn) {
            this.feRevertBtn.addEventListener('click', () => {
                if (confirm('Are you sure you want to discard all changes?')) {
                    eventBus.emit('revert-triggered');
                }
            });
        }

        // Thumbnail Click - page navigation now handled by main.js via viewer.goToPage()
        // Active state is set in viewer.js renderThumbnails()

        // Zoom Controls
        const zoomInBtn = document.getElementById('zoomInBtn');
        const zoomOutBtn = document.getElementById('zoomOutBtn');

        if (zoomInBtn) {
            zoomInBtn.addEventListener('click', () => {
                eventBus.emit('zoom-in');
            });
        }
        if (zoomOutBtn) {
            zoomOutBtn.addEventListener('click', () => {
                eventBus.emit('zoom-out');
            });
        }
    }

    handleFile(files) {
        if (files && files[0]) {
            eventBus.emit('file-selected', files[0]);
        }
    }

    showHero() {
        if (this.mainHeader) this.mainHeader.style.display = 'block';
        this.heroSection.classList.remove('hidden');
        this.fullEditorSection.classList.add('hidden');
        this.resetViews();
        if (this.saveBtn) this.saveBtn.disabled = true;
    }



    showFullEditor() {
        if (this.mainHeader) this.mainHeader.style.display = 'none';
        this.fullEditorSection.classList.remove('hidden');
        // Scroll to top when full editor opens
        if (this.feMainCanvas) {
            this.feMainCanvas.scrollTop = 0;
        }
        eventBus.emit('full-editor-shown');
    }

    resetViews() {
        if (this.editorContainer) this.editorContainer.innerHTML = '';
        this.feMainCanvas.innerHTML = '';
        this.feSidebar.innerHTML = '';
        // Also hide property sidebar
        const propSidebar = document.getElementById('fePropertySidebar');
        if (propSidebar) propSidebar.classList.add('hidden');
    }
}

export const uiManager = new UIManager();
