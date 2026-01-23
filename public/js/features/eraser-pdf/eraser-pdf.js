import { eventBus } from '../../core/events.js';

export class EraserPdfFeature {
    constructor() {
        this.isActive = false;
        // Bind to the new Redact button ID
        this.feEraserBtn = document.getElementById('feRedactBtn');

        // Property sidebar elements
        this.sidebar = document.getElementById('fePropertySidebar');
        this.propGroup = document.getElementById('propRedactGroup');
        this.colorPalette = this.propGroup ? this.propGroup.querySelector('.color-palette') : null;

        // Default settings
        this.redactColor = '#000000'; // Default black

        // Page data for eraser rectangles
        this.pageData = {}; // { pageNum: { stage, layer, scale } }

        // Selection state
        this.isSelecting = false;
        this.selectionStart = null;
        this.currentRect = null;

        // History for undo
        this.history = [];
        this.maxHistory = 50;

        this.bindEvents();
    }

    bindEvents() {
        if (this.feEraserBtn) {
            this.feEraserBtn.addEventListener('click', () => {
                console.log('Redact button clicked');
                this.toggle(!this.isActive);
            });
        }

        // Color selection
        if (this.colorPalette) {
            this.colorPalette.querySelectorAll('.color-swatch').forEach(swatch => {
                swatch.addEventListener('click', (e) => {
                    // Update active state
                    this.colorPalette.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
                    e.target.classList.add('active');

                    // Set color
                    this.redactColor = e.target.dataset.color;
                    console.log('Redact color set to:', this.redactColor);
                });
            });
        }

        eventBus.on('feature-selected', (feature) => {
            if (feature !== 'eraser-pdf' && this.isActive) {
                this.disable();
            }
        });

        eventBus.on('file-loaded', () => {
            this.isActive = false;
            this.pageData = {};
            this.history = [];
            this.updateSidebar();
        });

        // Keyboard shortcut for undo
        const self = this;
        document.addEventListener('keydown', function (e) {
            if (!self.isActive) return;
            if (e.ctrlKey && e.key === 'z') {
                e.preventDefault();
                if (self.history && self.history.length > 0) {
                    const rect = self.history.pop();
                    const layer = rect.getLayer();
                    rect.destroy();
                    if (layer) layer.batchDraw();
                    console.log('Redact: Undid last rectangle');
                }
            }
        });

        eventBus.on('page-rendered', (data) => {
            this.attachToPage(data);
        });
    }

    attachToPage({ pageContainer, pageNum, viewport, scale }) {
        const fullEditor = document.getElementById('fullEditorSection');
        if (!fullEditor || !fullEditor.contains(pageContainer)) return;
        if (this.pageData[pageNum]) return;

        const stageDiv = document.createElement('div');
        stageDiv.className = 'eraser-stage';
        stageDiv.style.cssText = `
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            z-index: 88;
            pointer-events: none;
        `;
        pageContainer.appendChild(stageDiv);

        const stage = new Konva.Stage({
            container: stageDiv,
            width: viewport.width,
            height: viewport.height
        });

        const layer = new Konva.Layer({ name: 'eraser-layer' });
        stage.add(layer);

        this.pageData[pageNum] = { stage, layer, scale, pageContainer };
        console.log('Redact: Attached to page', pageNum);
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
        eventBus.emit('feature-selected', 'eraser-pdf'); // Keeping internal name 'eraser-pdf' for now to avoid breaking other things

        if (this.feEraserBtn) this.feEraserBtn.classList.add('active');

        this.attachToExistingPages();
        this.setPointerEvents(true);
        this.setCursor(true);
        this.setupSelection();
        this.updateSidebar();

        console.log('Redact: Enabled - Click and drag to censor area');
    }

    disable() {
        this.isActive = false;
        this.isSelecting = false;

        if (this.feEraserBtn) this.feEraserBtn.classList.remove('active');

        this.setPointerEvents(false);
        this.setCursor(false);
        this.removeSelection();
        this.updateSidebar();

        console.log('Redact: Disabled');
    }

    updateSidebar() {
        const groups = {
            redact: document.getElementById('propRedactGroup'),
            text: document.getElementById('propTextStyleGroup'),
            thickness: document.getElementById('propThicknessGroup'),
            shapes: document.getElementById('propShapesGroup'),
            color: document.getElementById('propColorGroup'),
            background: document.getElementById('propBackgroundGroup')
        };

        if (this.sidebar) {
            if (this.isActive) {
                this.sidebar.classList.remove('hidden');

                // Show Redact options
                if (groups.redact) groups.redact.style.display = 'block';

                // Hide irrelevant options
                if (groups.text) groups.text.style.display = 'none';
                if (groups.thickness) groups.thickness.style.display = 'none';
                if (groups.shapes) groups.shapes.style.display = 'none';
                if (groups.color) groups.color.style.display = 'none';
                if (groups.background) groups.background.style.display = 'none';

            } else {
                // Hide Redact options
                if (groups.redact) groups.redact.style.display = 'none';

                // Restore defaults (Text/Color/Background visible, Thickness/Shapes hidden)
                // We rely on other tools setting their state, but resetting to "default" helps
                if (groups.text) groups.text.style.display = ''; // Default visible
                if (groups.thickness) groups.thickness.style.display = 'none'; // Default hidden
                if (groups.shapes) groups.shapes.style.display = 'none'; // Default hidden
                if (groups.color) groups.color.style.display = ''; // Default visible
                if (groups.background) groups.background.style.display = ''; // Default visible
            }
        }
    }

    attachToExistingPages() {
        if (Object.keys(this.pageData).length > 0) return;

        const fullEditor = document.getElementById('fullEditorSection');
        const pageContainers = fullEditor?.querySelectorAll('.pdf-page-container') || [];

        pageContainers.forEach((pageContainer, index) => {
            const pageNum = index + 1;
            if (this.pageData[pageNum]) return;

            const canvas = pageContainer.querySelector('canvas');
            if (!canvas) return;

            const stageDiv = document.createElement('div');
            stageDiv.className = 'eraser-stage';
            stageDiv.style.cssText = `
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                z-index: 88;
                pointer-events: auto;
            `;
            pageContainer.appendChild(stageDiv);

            const stage = new Konva.Stage({
                container: stageDiv,
                width: canvas.width,
                height: canvas.height
            });

            const layer = new Konva.Layer({ name: 'eraser-layer' });
            stage.add(layer);

            const scale = canvas.width / pageContainer.offsetWidth;
            this.pageData[pageNum] = { stage, layer, scale, pageContainer };
            console.log('Redact: Attached to existing page', pageNum, 'scale:', scale);
        });
    }

    setPointerEvents(enable) {
        Object.values(this.pageData).forEach(pd => {
            if (pd.stage) {
                pd.stage.container().style.pointerEvents = enable ? 'auto' : 'none';
            }
        });
    }

    setCursor(enable) {
        const fullEditor = document.getElementById('fullEditorSection');
        const pageContainers = fullEditor?.querySelectorAll('.pdf-page-container') || [];
        pageContainers.forEach(c => {
            c.style.cursor = enable ? 'crosshair' : 'default';
        });
    }

    setupSelection() {
        Object.entries(this.pageData).forEach(([pageNum, data]) => {
            const stage = data.stage;
            const layer = data.layer;

            stage.off('.eraser');

            stage.on('mousedown.eraser touchstart.eraser', (e) => {
                if (!this.isActive) return;
                this.isSelecting = true;

                const pos = stage.getPointerPosition();
                this.selectionStart = pos;

                // Create selection rectangle (dashed border while selecting)
                this.currentRect = new Konva.Rect({
                    x: pos.x,
                    y: pos.y,
                    width: 0,
                    height: 0,
                    stroke: this.redactColor, // Use selected color for outline
                    strokeWidth: 2,
                    dash: [5, 5],
                    fill: this.hexToRgba(this.redactColor, 0.2), // Semi-transparent fill
                    name: 'selection-preview'
                });

                layer.add(this.currentRect);
                layer.batchDraw();
            });

            stage.on('mousemove.eraser touchmove.eraser', (e) => {
                if (!this.isSelecting || !this.currentRect || !this.selectionStart) return;

                const pos = stage.getPointerPosition();
                const x = Math.min(this.selectionStart.x, pos.x);
                const y = Math.min(this.selectionStart.y, pos.y);
                const width = Math.abs(pos.x - this.selectionStart.x);
                const height = Math.abs(pos.y - this.selectionStart.y);

                this.currentRect.x(x);
                this.currentRect.y(y);
                this.currentRect.width(width);
                this.currentRect.height(height);
                layer.batchDraw();
            });

            stage.on('mouseup.eraser touchend.eraser', () => {
                if (!this.isSelecting || !this.currentRect) return;

                // Get final dimensions
                const x = this.currentRect.x();
                const y = this.currentRect.y();
                const width = this.currentRect.width();
                const height = this.currentRect.height();

                // Remove preview rectangle
                this.currentRect.destroy();
                this.currentRect = null;
                this.isSelecting = false;
                this.selectionStart = null;

                // Minimum size check
                if (width < 5 || height < 5) {
                    layer.batchDraw();
                    return;
                }

                // Create solid rectangle with selected color
                const eraseRect = new Konva.Rect({
                    x: x,
                    y: y,
                    width: width,
                    height: height,
                    fill: this.redactColor,
                    name: 'eraser-rect'
                });

                // Store color for PDF save
                eraseRect.setAttr('bgColor', this.redactColor);

                layer.add(eraseRect);
                layer.batchDraw();

                // Add to history for undo
                this.history.push(eraseRect);
                if (this.history.length > this.maxHistory) {
                    this.history.shift();
                }

                console.log('Redact: Created rectangle at', x, y, 'size:', width, 'x', height, 'color:', this.redactColor);
            });
        });
    }

    removeSelection() {
        Object.values(this.pageData).forEach(pd => {
            if (pd.stage) {
                pd.stage.off('.eraser');
            }
        });
    }

    // Helper: Hex to RGBA for selection preview
    hexToRgba(hex, alpha) {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    getAnnotations() {
        const annotations = [];

        Object.entries(this.pageData).forEach(([pageNum, data]) => {
            const layer = data.layer;
            if (!layer) return;

            layer.find('.eraser-rect').forEach(rect => {
                annotations.push({
                    type: 'eraser-rect',
                    pageNum: parseInt(pageNum),
                    x: rect.x(),
                    y: rect.y(),
                    width: rect.width(),
                    height: rect.height(),
                    color: rect.getAttr('bgColor') || '#000000',
                    scale: data.scale || 1
                });
            });
        });

        console.log('Redact: getAnnotations returning', annotations.length, 'annotations');
        return annotations;
    }
}

export const eraserPdfFeature = new EraserPdfFeature();
