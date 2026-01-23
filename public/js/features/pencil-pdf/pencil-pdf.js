import { eventBus } from '../../core/events.js';
import { editPdfFeature } from '../edit-pdf/edit-pdf.js';


export class PencilPdfFeature {
    constructor() {
        this.isActive = false;
        // Find button by text "Pencil"
        this.fePencilBtn = Array.from(document.querySelectorAll('.tool-btn')).find(btn => btn.innerText.includes('Pencil'));
        this.mainCanvas = document.getElementById('feMainCanvas');

        // Drawing State
        this.isDrawing = false;
        this.currentLine = null;
        this.currentColor = '#FF0000'; // Default color
        this.currentWidth = 5; // Default width

        // History
        this.history = [];

        // UI Elements
        this.sidebar = document.getElementById('fePropertySidebar');
        this.thicknessGroup = document.getElementById('propThicknessGroup');
        this.textStyleGroup = document.getElementById('propTextStyleGroup');
        this.widthInput = document.getElementById('propStrokeWidth');
        this.widthVal = document.getElementById('propStrokeWidthVal');
        this.colorPalette = document.getElementById('propColorPalette');

        // Bind events once if possible, or re-bind safe?
        // Better to bind once and update state.
        if (this.widthInput) {
            this.widthInput.value = this.currentWidth; // Set initial value
            if (this.widthVal) this.widthVal.textContent = this.currentWidth + 'px';
            this.widthInput.addEventListener('input', (e) => {
                this.currentWidth = parseInt(e.target.value, 10);
                if (this.widthVal) this.widthVal.textContent = this.currentWidth + 'px';
            });
        }

        if (this.colorPalette) {
            // Set initial active color
            const initialSwatch = this.colorPalette.querySelector(`.color-swatch[data-color="${this.currentColor}"]`);
            if (initialSwatch) initialSwatch.classList.add('active');

            this.colorPalette.querySelectorAll('.color-swatch').forEach(swatch => {
                swatch.addEventListener('click', (e) => {
                    // Reset active
                    this.colorPalette.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
                    e.target.classList.add('active');
                    this.currentColor = e.target.dataset.color;
                });
            });
        }

        this.bindEvents();
    }

    bindEvents() {
        if (this.fePencilBtn) {
            this.fePencilBtn.addEventListener('click', () => {
                const willBeActive = !this.isActive;

                // If we are activating, we must emit FIRST so edit-pdf disables itself (and the stage)
                // THEN we enable the stage for us.
                if (willBeActive) {
                    eventBus.emit('feature-selected', 'pencil-pdf');
                }

                this.toggle(willBeActive);
            });
        }

        eventBus.on('feature-selected', (feature) => {
            if (feature !== 'pencil-pdf') {
                this.toggle(false, feature);
            }
        });

        // Listen for new pages to attach interaction if active
        eventBus.on('page-rendered', (data) => {
            if (this.isActive) {
                setTimeout(() => {
                    const pd = editPdfFeature.pageData[data.pageNum];
                    if (pd && pd.stage) {
                        this.enableStageInteraction(pd.stage);
                    }
                }, 100);
            }
        });

        // Undo Listener
        document.addEventListener('keydown', (e) => {
            if (!this.isActive) return;
            if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
                e.preventDefault();
                this.undo();
            }
        });
    }

    undo() {
        if (this.history.length === 0) return;
        const lastLine = this.history.pop();
        lastLine.destroy();

        // Redraw valid layers
        const layer = lastLine.getLayer();
        if (layer) layer.batchDraw();
    }

    toggle(active, nextFeature) {
        if (active) {
            this.enable();
        } else {
            this.disable(nextFeature);
        }
    }

    async toggleTextLayers(enableBehavior) {
        // 'none' = disable interactions (for drawing) -> enableBehavior = false
        // 'auto' = enable interactions (for text edit) -> enableBehavior = true
        // legacy support: accept 'none'/'auto' strings or booleans

        let pointerEventsVal = 'auto'; // Default enable
        if (enableBehavior === 'none' || enableBehavior === false) {
            pointerEventsVal = 'none';
        }

        const layers = document.querySelectorAll('.textLayer, .annotationLayer');
        layers.forEach(el => {
            el.style.pointerEvents = pointerEventsVal;
        });

        // Return pages for chaining if needed
        return Object.values(editPdfFeature.pageData || {});
    }

    async enable() {
        if (this.isActive) return;
        this.isActive = true;

        if (this.fePencilBtn) this.fePencilBtn.classList.add('active');
        this.mainCanvas.style.cursor = 'crosshair';

        // Show Sidebar and toggle groups
        if (this.sidebar) {
            this.sidebar.classList.remove('hidden');
            if (this.thicknessGroup) this.thicknessGroup.style.display = 'block';
            if (this.textStyleGroup) this.textStyleGroup.style.display = 'none';
        }

        const stages = await this.toggleTextLayers(false);

        // Enable interaction on all existing pages
        stages.forEach(pd => {
            if (pd.stage) this.enableStageInteraction(pd.stage);
        });

        console.log('Pencil tool enabled');
    }

    async disable(nextFeature) {
        if (!this.isActive) return;
        this.isActive = false;

        if (this.fePencilBtn) this.fePencilBtn.classList.remove('active');
        this.mainCanvas.style.cursor = 'default';

        // Hide Sidebar (Edit Pdf will show it if needed, but we should reset state or hide)
        if (this.sidebar) {
            if (nextFeature !== 'edit-pdf') {
                this.sidebar.classList.add('hidden');
            }
            // Restore default state for other tools
            if (this.thicknessGroup) this.thicknessGroup.style.display = 'none';
            if (this.textStyleGroup) this.textStyleGroup.style.display = 'block';
        }

        let stages;
        if (nextFeature === 'eraser-pdf') {
            // Don't re-enable text layers if we are going to eraser (which needs them off)
            stages = Object.values(editPdfFeature.pageData || {});
        } else {
            stages = await this.toggleTextLayers(true);
        }

        // If switching to Eraser, we MUST keep the layer listening so Eraser can detect hits.
        // If switching to anything else (or nothing), disable interaction to prevent blocking.
        if (nextFeature !== 'eraser-pdf') {
            stages.forEach(pd => {
                if (pd.stage) this.disableStageInteraction(pd.stage);
            });
        }

        console.log('Pencil tool disabled');
    }


    enableStageInteraction(stage) {
        stage.listening(true);
        stage.container().style.pointerEvents = 'auto';
        stage.container().style.zIndex = '100'; // Force high z-index

        // Create or Get Pencil Layer
        let pencilLayer = stage.findOne('.pencil-layer');
        if (!pencilLayer) {
            pencilLayer = new Konva.Layer({ name: 'pencil-layer' });
            stage.add(pencilLayer);
            pencilLayer.moveToTop();
        }
        pencilLayer.visible(true);

        // Add a "Catch-all" transparent background rect to ensure events are captured
        let bgRect = pencilLayer.findOne('.pencil-bg-rect');
        if (!bgRect) {
            bgRect = new Konva.Rect({
                x: 0,
                y: 0,
                width: stage.width(),
                height: stage.height(),
                fill: 'transparent',
                name: 'pencil-bg-rect',
                listening: true
            });
            pencilLayer.add(bgRect);
            bgRect.moveToBottom();
        }

        // Remove old listeners
        stage.off('.pencil');

        // Add Listeners - PROPER KONVA EVENTS
        stage.on('mousedown.pencil touchstart.pencil', (e) => {
            if (!this.isActive) return;
            this.isDrawing = true;
            const pos = stage.getPointerPosition();

            this.currentLine = new Konva.Line({
                stroke: this.currentColor,
                strokeWidth: this.currentWidth,
                globalCompositeOperation: 'source-over',
                points: [pos.x, pos.y],
                draggable: false,
                tension: 0.5,
                lineCap: 'round',
                lineJoin: 'round',
                name: 'drawing-line',
                listening: false // Optimization: don't mistakenly catch own clicks
            });
            pencilLayer.add(this.currentLine);
            pencilLayer.batchDraw();
        });

        stage.on('mousemove.pencil touchmove.pencil', (e) => {
            if (!this.isActive || !this.isDrawing || !this.currentLine) return;
            e.evt.preventDefault(); // Stop scrolling

            const pos = stage.getPointerPosition();
            if (!pos) return;

            const newPoints = this.currentLine.points().concat([pos.x, pos.y]);
            this.currentLine.points(newPoints);
            pencilLayer.batchDraw();
        });

        stage.on('mouseup.pencil touchend.pencil', () => {
            if (this.isDrawing && this.currentLine) {
                this.history.push(this.currentLine); // Add to history
            }
            this.isDrawing = false;
        });

        pencilLayer.batchDraw();
    }

    disableStageInteraction(stage) {
        stage.off('.pencil');
        stage.container().style.zIndex = 'auto'; // Reset z-index

        const pencilLayer = stage.findOne('.pencil-layer');
        if (pencilLayer) {
            pencilLayer.listening(false); // Stop interaction, but KEEP VISIBLE
        }
    }

    getAnnotations() {
        console.log('Pencil: generating annotations');
        const changes = [];

        // Helper to find page num
        const findPageNum = (stage) => {
            for (const [pageNum, data] of Object.entries(editPdfFeature.pageData)) {
                if (data.stage === stage) return parseInt(pageNum);
            }
            return 1;
        };

        const pages = Object.values(editPdfFeature.pageData || {});

        pages.forEach(pd => {
            const stage = pd.stage;
            const viewport = pd.viewport;
            const scale = pd.scale || (viewport ? viewport.scale : 1);

            const pencilLayer = stage.findOne('.pencil-layer');
            if (pencilLayer) {
                pencilLayer.find('.drawing-line').forEach(line => {
                    changes.push({
                        type: 'drawing-line',
                        pageNum: findPageNum(stage),
                        scale: scale, // IMPORTANT for saving
                        points: line.points(),
                        stroke: line.stroke(),
                        strokeWidth: line.strokeWidth(),
                        opacity: line.opacity(),
                        tension: line.tension()
                    });
                });
            }
        });
        return changes;
    }
}
// Removed external featureHelper to prevent scope issues
export const pencilPdfFeature = new PencilPdfFeature();
