import { eventBus } from '../../core/events.js';

export class ShapesPdfFeature {
    constructor() {
        this.isActive = false;
        this.feShapesBtn = document.getElementById('feShapesBtn');

        // Page data for each page
        this.pageData = {}; // { pageNum: { stage, layer, scale } }

        // Current settings
        this.currentShape = 'rect'; // line, arrow, rect, circle
        this.strokeColor = '#000000';
        this.strokeWidth = 3;

        // Drawing state
        this.isDrawing = false;
        this.startPoint = null;
        this.currentShapeNode = null;
        this.selectedNode = null;
        this.transformer = null;

        // History for undo
        this.history = [];
        this.maxHistory = 50;

        // DOM references
        this.sidebar = document.getElementById('fePropertySidebar');
        this.shapesGroup = document.getElementById('propShapesGroup');
        this.thicknessGroup = document.getElementById('propThicknessGroup');
        this.textStyleGroup = document.getElementById('propTextStyleGroup');
        this.colorPalette = document.getElementById('propColorPalette');
        this.strokeWidthInput = document.getElementById('propStrokeWidth');
        this.strokeWidthVal = document.getElementById('propStrokeWidthVal');
        this.deleteBtn = document.getElementById('propDelete');

        this.bindEvents();
    }

    bindEvents() {
        if (this.feShapesBtn) {
            this.feShapesBtn.addEventListener('click', () => {
                console.log('Shapes button clicked');
                this.toggle(!this.isActive);
            });
        }

        eventBus.on('feature-selected', (feature) => {
            if (feature !== 'shapes-pdf' && this.isActive) {
                this.disable();
            }
        });

        eventBus.on('file-loaded', () => {
            this.isActive = false;
            this.pageData = {};
            this.history = [];
            this.updateButtonState();
        });

        eventBus.on('page-rendered', (data) => {
            this.attachToPage(data);
        });

        // Shape selector buttons
        document.querySelectorAll('.shape-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const shape = e.currentTarget.dataset.shape;
                if (shape) {
                    this.setShape(shape);
                    document.querySelectorAll('.shape-btn').forEach(b => b.classList.remove('active'));
                    e.currentTarget.classList.add('active');
                }
            });
        });

        // Color palette
        if (this.colorPalette) {
            this.colorPalette.querySelectorAll('.color-swatch').forEach(swatch => {
                swatch.addEventListener('click', (e) => {
                    this.strokeColor = e.target.dataset.color;
                    if (this.selectedNode) {
                        this.selectedNode.stroke(this.strokeColor);
                        this.redrawAll();
                    }
                });
            });
        }

        // Stroke width
        if (this.strokeWidthInput) {
            this.strokeWidthInput.addEventListener('input', (e) => {
                this.strokeWidth = parseInt(e.target.value);
                if (this.strokeWidthVal) this.strokeWidthVal.textContent = this.strokeWidth + 'px';
                if (this.selectedNode) {
                    this.selectedNode.strokeWidth(this.strokeWidth);
                    this.redrawAll();
                }
            });
        }

        // Delete button
        if (this.deleteBtn) {
            this.deleteBtn.addEventListener('click', () => {
                if (this.isActive && this.selectedNode) {
                    this.deleteSelectedShape();
                }
            });
        }

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (!this.isActive) return;

            // Delete or Backspace to delete selected shape
            if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedNode) {
                e.preventDefault();
                this.deleteSelectedShape();
            }

            // Ctrl+Z to undo
            if (e.ctrlKey && e.key === 'z') {
                e.preventDefault();
                this.undo();
            }
        });
    }

    deleteSelectedShape() {
        if (!this.selectedNode) return;

        // Store for undo
        this.addToHistory({
            type: 'delete',
            node: this.selectedNode,
            parent: this.selectedNode.getLayer()
        });

        this.selectedNode.destroy();
        this.selectedNode = null;
        this.deselectAll();
        this.redrawAll();
        console.log('Shapes: Deleted selected shape');
    }

    addToHistory(action) {
        this.history.push(action);
        if (this.history.length > this.maxHistory) {
            this.history.shift();
        }
    }

    undo() {
        if (this.history.length === 0) {
            console.log('Shapes: Nothing to undo');
            return;
        }

        const action = this.history.pop();

        if (action.type === 'delete') {
            // Restore deleted shape
            action.parent.add(action.node);
            action.node.show();
            this.redrawAll();
            console.log('Shapes: Undid delete');
        } else if (action.type === 'create') {
            // Remove created shape
            action.node.destroy();
            this.redrawAll();
            console.log('Shapes: Undid create');
        }
    }

    attachToPage({ pageContainer, pageNum, viewport, scale }) {
        const fullEditor = document.getElementById('fullEditorSection');
        if (!fullEditor || !fullEditor.contains(pageContainer)) return;
        if (this.pageData[pageNum]) return;

        const stageDiv = document.createElement('div');
        stageDiv.className = 'shapes-stage';
        stageDiv.style.cssText = `
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            z-index: 90;
            pointer-events: none;
        `;
        pageContainer.appendChild(stageDiv);

        const stage = new Konva.Stage({
            container: stageDiv,
            width: viewport.width,
            height: viewport.height
        });

        const layer = new Konva.Layer();
        stage.add(layer);

        this.pageData[pageNum] = { stage, layer, scale, pageContainer };
        console.log('Shapes: Attached to page', pageNum);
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
        eventBus.emit('feature-selected', 'shapes-pdf');
        this.setupAllPagesInteraction();
        this.showSidebar();
        this.setPointerEvents(true);
    }

    disable() {
        this.isActive = false;
        this.updateButtonState();
        this.removeAllPagesInteraction();
        this.hideSidebar();
        this.setPointerEvents(false);
        this.selectedNode = null;
    }

    updateButtonState() {
        if (this.feShapesBtn) {
            this.feShapesBtn.classList.toggle('active', this.isActive);
        }
    }

    showSidebar() {
        if (this.sidebar) {
            setTimeout(() => {
                this.sidebar.classList.remove('hidden');
            }, 0);
        }
        if (this.shapesGroup) this.shapesGroup.style.display = 'block';
        if (this.thicknessGroup) this.thicknessGroup.style.display = 'block';
        if (this.textStyleGroup) this.textStyleGroup.style.display = 'none';
    }

    hideSidebar() {
        if (this.shapesGroup) this.shapesGroup.style.display = 'none';
    }

    setShape(shape) {
        this.currentShape = shape;
        console.log('Shapes: Selected shape:', shape);
    }

    setPointerEvents(enable) {
        Object.values(this.pageData).forEach(pd => {
            if (pd.stage) {
                pd.stage.container().style.pointerEvents = enable ? 'auto' : 'none';
            }
        });
    }

    setupAllPagesInteraction() {
        const fullEditor = document.getElementById('fullEditorSection');
        const pageContainers = fullEditor?.querySelectorAll('.pdf-page-container') || [];

        pageContainers.forEach((container, index) => {
            this.setupPageInteraction(container, index + 1);
        });
    }

    setupPageInteraction(pageContainer, pageNum) {
        const pageData = this.pageData[pageNum];
        if (!pageData) return;

        const stage = pageData.stage;
        const layer = pageData.layer;

        // Mouse/touch handlers for drawing
        stage.on('mousedown touchstart', (e) => {
            if (!this.isActive) return;
            if (e.target !== stage) return; // Clicked on existing shape

            this.isDrawing = true;
            const pos = stage.getPointerPosition();
            this.startPoint = pos;

            this.currentShapeNode = this.createShape(pos.x, pos.y);
            layer.add(this.currentShapeNode);
            layer.batchDraw();
        });

        stage.on('mousemove touchmove', (e) => {
            if (!this.isDrawing || !this.currentShapeNode) return;

            const pos = stage.getPointerPosition();
            this.updateShape(this.currentShapeNode, this.startPoint, pos);
            layer.batchDraw();
        });

        stage.on('mouseup touchend', (e) => {
            if (!this.isDrawing) return;
            this.isDrawing = false;

            if (this.currentShapeNode) {
                // Add to history for undo
                this.addToHistory({
                    type: 'create',
                    node: this.currentShapeNode,
                    parent: layer
                });
                this.addShapeInteraction(this.currentShapeNode, layer, pageNum);
            }
            this.currentShapeNode = null;
            this.startPoint = null;
        });

        // Click on stage to deselect
        stage.on('click tap', (e) => {
            if (e.target === stage) {
                this.deselectAll();
            }
        });
    }

    createShape(x, y) {
        const commonProps = {
            stroke: this.strokeColor,
            strokeWidth: this.strokeWidth,
            draggable: true,
            name: 'drawn-shape'
        };

        switch (this.currentShape) {
            case 'line':
                return new Konva.Line({
                    ...commonProps,
                    points: [x, y, x, y],
                    lineCap: 'round'
                });
            case 'arrow':
                return new Konva.Arrow({
                    ...commonProps,
                    points: [x, y, x, y],
                    pointerLength: 10,
                    pointerWidth: 10
                });
            case 'rect':
                return new Konva.Rect({
                    ...commonProps,
                    x: x,
                    y: y,
                    width: 0,
                    height: 0,
                    fill: 'transparent'
                });
            case 'circle':
                return new Konva.Ellipse({
                    ...commonProps,
                    x: x,
                    y: y,
                    radiusX: 0,
                    radiusY: 0,
                    fill: 'transparent'
                });
            case 'polygon':
                // Triangle by default
                return new Konva.Line({
                    ...commonProps,
                    points: [x, y, x, y, x, y],
                    closed: true,
                    fill: 'transparent'
                });
            default:
                return new Konva.Rect({
                    ...commonProps,
                    x: x,
                    y: y,
                    width: 0,
                    height: 0,
                    fill: 'transparent'
                });
        }
    }

    updateShape(node, start, end) {
        const width = end.x - start.x;
        const height = end.y - start.y;

        switch (this.currentShape) {
            case 'line':
            case 'arrow':
                node.points([start.x, start.y, end.x, end.y]);
                break;
            case 'rect':
                node.x(Math.min(start.x, end.x));
                node.y(Math.min(start.y, end.y));
                node.width(Math.abs(width));
                node.height(Math.abs(height));
                break;
            case 'circle':
                node.x(start.x + width / 2);
                node.y(start.y + height / 2);
                node.radiusX(Math.abs(width / 2));
                node.radiusY(Math.abs(height / 2));
                break;
            case 'polygon':
                // Triangle: top-center, bottom-left, bottom-right
                const cx = start.x + width / 2;
                node.points([
                    cx, start.y,
                    start.x, end.y,
                    end.x, end.y
                ]);
                break;
        }
    }

    addShapeInteraction(node, layer, pageNum) {
        // Create transformer for this shape
        const transformer = new Konva.Transformer({
            nodes: [],
            enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
            rotateEnabled: true
        });
        layer.add(transformer);

        node.on('click tap', (e) => {
            e.cancelBubble = true;
            this.deselectAll();
            this.selectedNode = node;
            transformer.nodes([node]);
            layer.batchDraw();
        });
    }

    deselectAll() {
        this.selectedNode = null;
        Object.values(this.pageData).forEach(pd => {
            pd.layer.find('Transformer').forEach(tr => tr.nodes([]));
            pd.layer.batchDraw();
        });
    }

    removeAllPagesInteraction() {
        Object.values(this.pageData).forEach(pd => {
            pd.stage.off('mousedown touchstart mousemove touchmove mouseup touchend click tap');
        });
    }

    redrawAll() {
        Object.values(this.pageData).forEach(pd => pd.layer.batchDraw());
    }

    getAnnotations() {
        const annotations = [];

        Object.entries(this.pageData).forEach(([pageNum, data]) => {
            data.layer.find('.drawn-shape').forEach(node => {
                const type = node.className.toLowerCase();

                // Get transformation values (from Transformer resizing)
                const scaleX = node.scaleX() || 1;
                const scaleY = node.scaleY() || 1;
                const rotation = node.rotation() || 0;

                const ann = {
                    type: 'drawing-shape',
                    shapeType: type,
                    pageNum: parseInt(pageNum),
                    stroke: node.stroke(),
                    strokeWidth: node.strokeWidth() * Math.max(scaleX, scaleY), // Scale stroke width too
                    scale: data.scale || 1,
                    rotation: rotation
                };

                if (type === 'line' || type === 'arrow') {
                    // Apply scale to points
                    const points = node.points();
                    const scaledPoints = [];
                    for (let i = 0; i < points.length; i += 2) {
                        scaledPoints.push(points[i] * scaleX);
                        scaledPoints.push(points[i + 1] * scaleY);
                    }
                    ann.points = scaledPoints;
                } else if (type === 'rect') {
                    ann.x = node.x();
                    ann.y = node.y();
                    // Include scale transformation in width/height
                    // Add 10% width buffer and 5% height buffer to compensate for
                    // font rendering differences between web fonts and PDF Helvetica
                    const widthBuffer = 1.10; // 10% extra width
                    const heightBuffer = 1.05; // 5% extra height
                    ann.width = node.width() * scaleX * widthBuffer;
                    ann.height = node.height() * scaleY * heightBuffer;
                } else if (type === 'ellipse') {
                    ann.x = node.x();
                    ann.y = node.y();
                    // Include scale transformation in radii
                    ann.radiusX = node.radiusX() * scaleX;
                    ann.radiusY = node.radiusY() * scaleY;
                }

                annotations.push(ann);
            });
        });

        console.log('Shapes: getAnnotations returning', annotations.length, 'annotations');
        annotations.forEach((ann, i) => {
            console.log(`Shape[${i}]: type=${ann.shapeType}, scale=${ann.scale}, x=${ann.x}, y=${ann.y}, w=${ann.width}, h=${ann.height}`);
        });
        return annotations;
    }
}

export const shapesPdfFeature = new ShapesPdfFeature();
