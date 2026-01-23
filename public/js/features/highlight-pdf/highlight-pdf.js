import { eventBus } from '../../core/events.js';
import { editPdfFeature } from '../edit-pdf/edit-pdf.js';

export class HighlightPdfFeature {
    constructor() {
        this.isActive = false;
        // Find button by text "Highlight"
        this.feHighlightBtn = Array.from(document.querySelectorAll('.tool-btn')).find(btn => btn.innerText.includes('Highlight'));
        this.mainCanvas = document.getElementById('feMainCanvas');

        // Drawing State
        this.isDrawing = false;
        this.currentLine = null;

        // History
        this.history = [];

        this.bindEvents();
    }

    bindEvents() {
        if (this.feHighlightBtn) {
            this.feHighlightBtn.addEventListener('click', () => {
                const willBeActive = !this.isActive;

                if (willBeActive) {
                    eventBus.emit('feature-selected', 'highlight-pdf');
                }

                this.toggle(willBeActive);
            });
        }

        eventBus.on('feature-selected', (feature) => {
            if (feature !== 'highlight-pdf') {
                this.toggle(false);
            }
        });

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

        const layer = lastLine.getLayer();
        if (layer) layer.batchDraw();
    }

    toggle(active) {
        this.isActive = active;
        const pages = Object.values(editPdfFeature.pageData || {});

        const toggleTextLayers = (enable) => {
            const layers = document.querySelectorAll('.textLayer, .annotationLayer');
            layers.forEach(el => {
                el.style.pointerEvents = enable ? 'auto' : 'none';
            });
        };

        if (this.isActive) {
            if (this.feHighlightBtn) this.feHighlightBtn.classList.add('active');
            this.mainCanvas.style.cursor = 'text'; // Or specific highlight cursor if available

            toggleTextLayers(false);

            pages.forEach(pd => {
                if (pd.stage) this.enableStageInteraction(pd.stage);
            });

        } else {
            if (this.feHighlightBtn) this.feHighlightBtn.classList.remove('active');
            this.mainCanvas.style.cursor = 'default';

            toggleTextLayers(true);

            pages.forEach(pd => {
                if (pd.stage) this.disableStageInteraction(pd.stage);
            });
        }
    }

    enableStageInteraction(stage) {
        stage.listening(true);
        stage.container().style.pointerEvents = 'auto';
        stage.container().style.zIndex = '100';

        // Create or Get Highlight Layer (Separate from Pencil?)
        // Let's reuse 'pencil-layer' name or create 'highlight-layer'
        // Ideally separate to manage z-indices if needed, but for now reuse logic.
        let highlightLayer = stage.findOne('.highlight-layer');
        if (!highlightLayer) {
            highlightLayer = new Konva.Layer({ name: 'highlight-layer' });
            stage.add(highlightLayer);
            highlightLayer.moveToTop();
        }
        highlightLayer.visible(true);

        // FIX: DON'T apply mix-blend-mode to stage container - it affects edit layer text
        // Instead, use opacity on the highlight layer itself for semi-transparent effect
        stage.container().style.mixBlendMode = 'normal'; // Reset/ensure no blend mode

        // Use layer opacity for highlight transparency effect
        highlightLayer.opacity(0.4); // Semi-transparent highlights
        highlightLayer.batchDraw();

        let bgRect = highlightLayer.findOne('.highlight-bg-rect');
        if (!bgRect) {
            bgRect = new Konva.Rect({
                x: 0,
                y: 0,
                width: stage.width(),
                height: stage.height(),
                fill: 'transparent',
                name: 'highlight-bg-rect',
                listening: true
            });
            highlightLayer.add(bgRect);
            bgRect.moveToBottom();
        }

        stage.off('.highlight');

        stage.on('mousedown.highlight touchstart.highlight', (e) => {
            if (!this.isActive) return;
            this.isDrawing = true;
            const pos = stage.getPointerPosition();

            this.currentLine = new Konva.Line({
                stroke: '#FFFF00', // Use HEX for saver compatibility
                strokeWidth: 15,
                globalCompositeOperation: 'source-over',
                opacity: 1,
                points: [pos.x, pos.y],
                draggable: false,
                tension: 0.5,
                lineCap: 'round',
                lineJoin: 'round',
                name: 'highlight-line',
                listening: false
            });
            highlightLayer.add(this.currentLine);
            highlightLayer.batchDraw();
        });

        stage.on('mousemove.highlight touchmove.highlight', (e) => {
            if (!this.isActive || !this.isDrawing || !this.currentLine) return;
            e.evt.preventDefault();

            const pos = stage.getPointerPosition();
            if (!pos) return;

            const newPoints = this.currentLine.points().concat([pos.x, pos.y]);
            this.currentLine.points(newPoints);
            highlightLayer.batchDraw();
        });

        stage.on('mouseup.highlight touchend.highlight', () => {
            if (this.isDrawing && this.currentLine) {
                this.history.push(this.currentLine);
            }
            this.isDrawing = false;
        });

        highlightLayer.batchDraw();
    }

    disableStageInteraction(stage) {
        stage.off('.highlight');
        stage.container().style.zIndex = 'auto'; // Reset z-index
        stage.container().style.mixBlendMode = 'normal'; // FIX: Reset blend mode

        const highlightLayer = stage.findOne('.highlight-layer');
        if (highlightLayer) {
            highlightLayer.listening(false); // Stop interaction, but KEEP VISIBLE
        }
    }

    getAnnotations() {
        const changes = [];
        // Feature Helper (Duplicated for POC speed, should be shared util)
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

            const highlightLayer = stage.findOne('.highlight-layer');
            if (highlightLayer) {
                highlightLayer.find('.highlight-line').forEach(line => {
                    changes.push({
                        type: 'drawing-line', // Reusing same type, styles vary
                        subtype: 'highlight',
                        pageNum: findPageNum(stage),
                        scale: scale, // IMPORTANT
                        points: line.points(),
                        stroke: line.stroke(),
                        strokeWidth: line.strokeWidth(),
                        // Reduced opacity for better PDF highlight transparency
                        opacity: 0.3,
                        tension: line.tension()
                    });
                });
            }
        });
        return changes;
    }
}

export const highlightPdfFeature = new HighlightPdfFeature();

