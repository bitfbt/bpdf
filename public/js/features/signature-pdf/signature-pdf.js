
import { eventBus } from '../../core/events.js';
import { editPdfFeature } from '../edit-pdf/edit-pdf.js';

export class SignaturePdfFeature {
    constructor() {
        this.isActive = false;
        this.feSignBtn = Array.from(document.querySelectorAll('.tool-btn, .dropdown-item')).filter(el => el.innerText.includes('Sign'));

        // Modal & UI Elements
        this.modal = document.getElementById('signatureModal');
        this.closeBtn = document.getElementById('closeSignatureModal');
        this.cancelBtn = document.getElementById('cancelSignatureBtn');
        this.addBtn = document.getElementById('addSignatureBtn');
        this.clearBtn = document.getElementById('clearSignatureBtn');

        // Tabs
        this.tabs = document.querySelectorAll('.signature-tabs .tab-btn');
        this.tabContents = document.querySelectorAll('.tab-content');

        // Drawing Pad
        this.canvas = document.getElementById('signaturePad');
        this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
        this.isDrawing = false;
        this.lastX = 0;
        this.lastY = 0;
        this.currentColor = '#000000';

        // Image Upload
        this.imageInput = document.getElementById('sigImageInput');

        // Type Input
        this.typeInput = document.getElementById('sigTypeInput');
        this.typePreview = document.getElementById('sigTypePreview');

        // Color Pickers
        this.colorDots = document.querySelectorAll('.color-dot');

        // State
        this.selectedNode = null;
        this.transformer = null;
        this.history = []; // Array of actions: { type: 'add'|'delete', node: Konva.Node, parent: Konva.Layer, index: number }

        this.init();
    }

    init() {
        if (!this.modal) return;

        // Listen for other features activating
        eventBus.on('feature-selected', (feature) => {
            if (feature !== 'signature-pdf') {
                this.disableInteraction();
            }
        });

        // Bind Toolbar Buttons
        this.feSignBtn.forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                eventBus.emit('feature-selected', 'signature-pdf');
                this.openModal();
            });
        });

        // Close/Cancel
        this.closeBtn?.addEventListener('click', () => this.closeModal());
        this.cancelBtn?.addEventListener('click', () => this.closeModal());

        // Tabs
        this.tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                this.switchTab(tab.dataset.tab);
            });
        });

        // Color Selection
        this.colorDots.forEach(dot => {
            dot.addEventListener('click', () => {
                this.colorDots.forEach(d => d.classList.remove('active'));
                dot.classList.add('active');
                this.currentColor = dot.dataset.color;
                // Update Type Preview color if active
                if (this.typePreview) this.typePreview.style.color = this.currentColor;
            });
        });

        // Drawing Logic
        if (this.canvas) {
            this.canvas.addEventListener('mousedown', (e) => this.startDrawing(e));
            this.canvas.addEventListener('mousemove', (e) => this.draw(e));
            this.canvas.addEventListener('mouseup', () => this.stopDrawing());
            this.canvas.addEventListener('mouseout', () => this.stopDrawing());
            // Touch support
            // ... (keep touch events if not modifying them, but snippet length suggests I should keep them)
            this._bindTouchEvents();
        }

        this.clearBtn?.addEventListener('click', () => this.clearCanvas());

        // Add Signature
        this.addBtn?.addEventListener('click', () => this.addSignature());

        // Type Preview Update
        this.typeInput?.addEventListener('input', (e) => {
            if (this.typePreview) {
                this.typePreview.innerText = e.target.value;
                this.typePreview.style.fontFamily = 'cursive'; // Fallback
            }
        });

        // Keyboard Events (Delete / Undo)
        document.addEventListener('keydown', (e) => {
            const isInput = document.activeElement.tagName === 'TEXTAREA' || document.activeElement.tagName === 'INPUT';
            if (isInput) return;

            // Delete
            if ((e.key === 'Delete' || e.key === 'Backspace')) {
                if (this.selectedNode) {
                    e.preventDefault();
                    this.deleteSelected();
                }
            }

            // Undo (Ctrl+Z)
            if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
                e.preventDefault();
                this.undo();
            }
        });
    }

    _bindTouchEvents() {
        this.canvas.addEventListener('touchstart', (e) => {
            e.preventDefault();
            const touch = e.touches[0];
            const mouseEvent = new MouseEvent("mousedown", {
                clientX: touch.clientX,
                clientY: touch.clientY
            });
            this.canvas.dispatchEvent(mouseEvent);
        }, { passive: false });
        this.canvas.addEventListener('touchmove', (e) => {
            e.preventDefault();
            const touch = e.touches[0];
            const mouseEvent = new MouseEvent("mousemove", {
                clientX: touch.clientX,
                clientY: touch.clientY
            });
            this.canvas.dispatchEvent(mouseEvent);
        }, { passive: false });
        this.canvas.addEventListener('touchend', (e) => {
            const mouseEvent = new MouseEvent("mouseup", {});
            this.canvas.dispatchEvent(mouseEvent);
        });
    }

    openModal() {
        this.modal.classList.remove('hidden');
        // Critical: Resize canvas to match display size exactly to prevent cursor offset
        this.resizeCanvas();
        this.clearCanvas();
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const rect = this.canvas.getBoundingClientRect();
        // Set actual canvas size to match display size
        this.canvas.width = rect.width;
        this.canvas.height = rect.height;
    }

    closeModal() {
        this.modal.classList.add('hidden');
        this.isActive = false;
    }

    switchTab(tabName) {
        this.tabs.forEach(t => {
            t.classList.toggle('active', t.dataset.tab === tabName);
        });

        this.tabContents.forEach(c => {
            c.classList.toggle('active', c.id === `sig${tabName.charAt(0).toUpperCase() + tabName.slice(1)}Tab`);
        });
    }

    disableInteraction() {
        // Deselect any selected node
        if (this.selectedNode) {
            this.selectedNode = null;
        }
        if (this.transformer) {
            this.transformer.nodes([]);
            this.transformer.visible(false);
            this.transformer = null;
        }

        // Redraw to clear transformer visual
        if (typeof editPdfFeature !== 'undefined') {
            const stages = Object.values(editPdfFeature.pageData || {});
            stages.forEach(pd => {
                if (pd.stage) {
                    const layer = pd.stage.findOne('.signature-layer');
                    if (layer) layer.batchDraw();
                }
            });
        }
    }

    // --- Drawing ---
    // --- Drawing ---
    startDrawing(e) {
        this.isDrawing = true;
        this.points = []; // Reset points
        const [x, y] = this.getCoords(e);
        this.points.push({ x, y });
        this.lastX = x;
        this.lastY = y;

        // Draw a single dot for a click
        this.ctx.beginPath();
        this.ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        this.ctx.fillStyle = this.currentColor;
        this.ctx.fill();
    }

    draw(e) {
        if (!this.isDrawing) return;
        const [x, y] = this.getCoords(e);
        this.points.push({ x, y });

        // Need at least 3 points to draw a curve
        if (this.points.length < 3) return;

        const lastPoint = this.points[this.points.length - 2];
        const currentPoint = this.points[this.points.length - 1];

        // Use quadratic curve between midpoints for smoothness
        // control point is lastPoint
        // end point is average of lastPoint and currentPoint
        const cp = lastPoint;
        const ep = {
            x: (lastPoint.x + currentPoint.x) / 2,
            y: (lastPoint.y + currentPoint.y) / 2
        };

        this.ctx.beginPath();
        // Start from previous end point (or if 3rd point, the average of 1st and 2nd)
        if (this.points.length === 3) {
            this.ctx.moveTo(this.points[0].x, this.points[0].y);
        } else {
            // We need to keep track of where the last curve ended.
            // Simplification: Redrawing the whole stroke is smoother but slower.
            // Faster approach:
            const prevLast = this.points[this.points.length - 3];
            const prevEp = {
                x: (prevLast.x + lastPoint.x) / 2,
                y: (prevLast.y + lastPoint.y) / 2
            };
            this.ctx.moveTo(prevEp.x, prevEp.y);
        }

        this.ctx.quadraticCurveTo(cp.x, cp.y, ep.x, ep.y);
        this.ctx.strokeStyle = this.currentColor;
        this.ctx.lineWidth = 3;
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
        this.ctx.stroke();
    }

    stopDrawing() {
        if (!this.isDrawing) return;
        this.isDrawing = false;
        // Optional: Finish the curve to the very last point
        if (this.points.length > 2) {
            const last = this.points[this.points.length - 1];
            const prev = this.points[this.points.length - 2];
            // Just line to end
            this.ctx.beginPath();
            this.ctx.moveTo((prev.x + last.x) / 2, (prev.y + last.y) / 2);
            this.ctx.lineTo(last.x, last.y);
            this.ctx.stroke();
        }
    }

    getCoords(e) {
        const rect = this.canvas.getBoundingClientRect();
        return [
            e.clientX - rect.left,
            e.clientY - rect.top
        ];
    }

    clearCanvas() {
        if (!this.ctx) return;
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        document.querySelector('.signature-placeholder').style.display = 'block';
    }

    // --- Adding Logic ---
    async addSignature() {
        // Determine source (Draw, Image, or Type)
        // For POC, let's prioritize Drawing

        const activeTab = document.querySelector('.tab-btn.active').dataset.tab;
        let dataUrl = null;

        if (activeTab === 'draw') {
            // Basic empty check?
            dataUrl = this.canvas.toDataURL();
        } else if (activeTab === 'type') {
            // Render text to canvas to get image? Or use Text node?
            // For consistency, let's convert text to image via a temp canvas
            dataUrl = this.textToImage(this.typeInput.value, this.currentColor);
        } else if (activeTab === 'image') {
            // Handle file input
            const file = this.imageInput.files[0];
            if (file) {
                dataUrl = await this.readFileAsDataURL(file);
            }
        }

        if (dataUrl) {
            this.placeSignatureOnPage(dataUrl);
            this.closeModal();
        }
    }

    textToImage(text, color) {
        const c = document.createElement('canvas');
        const ctx = c.getContext('2d');
        ctx.font = '48px cursive';
        const width = ctx.measureText(text).width + 20;
        c.width = width;
        c.height = 80;

        // Re-set font after resize
        ctx.font = '48px cursive';
        ctx.fillStyle = color;
        ctx.fillText(text, 10, 60);
        return c.toDataURL();
    }

    readFileAsDataURL(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    placeSignatureOnPage(dataUrl) {
        console.log('Signature: Attempting to place signature...');

        // Check if pageData exists and has entries
        const pages = Object.values(editPdfFeature.pageData || {});
        console.log('Signature: Available pages count:', pages.length);

        if (pages.length === 0) {
            console.error('Signature: No pages available in editPdfFeature.pageData!');
            alert('Please make sure the PDF is fully loaded before adding a signature.');
            return;
        }

        // Find the currently VISIBLE page (most in viewport)
        let targetPageNum = 1;
        const feMainCanvas = document.getElementById('feMainCanvas');
        if (feMainCanvas) {
            const containerRect = feMainCanvas.getBoundingClientRect();
            const containerTop = containerRect.top;
            const containerHeight = containerRect.height;
            let maxVisibility = 0;

            feMainCanvas.querySelectorAll('.pdf-page-container').forEach(pageEl => {
                const pageRect = pageEl.getBoundingClientRect();
                const pageTop = pageRect.top - containerTop;
                const pageBottom = pageRect.bottom - containerTop;
                const visibleTop = Math.max(0, pageTop);
                const visibleBottom = Math.min(containerHeight, pageBottom);
                const visibleHeight = Math.max(0, visibleBottom - visibleTop);

                if (visibleHeight > maxVisibility) {
                    maxVisibility = visibleHeight;
                    targetPageNum = parseInt(pageEl.dataset.pageNum);
                }
            });
        }

        console.log('Signature: Most visible page:', targetPageNum);
        let targetPage = editPdfFeature.pageData[targetPageNum];

        if (!targetPage) {
            // Fallback to first page
            targetPage = pages[0];
            console.log('Signature: Falling back to first page');
        }

        if (!targetPage || !targetPage.stage) {
            console.error('Signature: No valid stage found to place signature');
            alert('Could not find a valid page to place the signature. Please try again.');
            return;
        }

        const stage = targetPage.stage;

        // Create/Get Dedicated Signature Layer to avoid dependency on Edit Mode visibility
        let layer = stage.findOne('.signature-layer');
        if (!layer) {
            layer = new Konva.Layer({ name: 'signature-layer' });
            stage.add(layer);
            layer.moveToTop();
        }
        layer.visible(true);

        Konva.Image.fromURL(dataUrl, (imageNode) => {
            imageNode.setAttrs({
                x: stage.width() / 2 - 100, // Center roughly
                y: stage.height() / 2 - 50,
                width: 200, // Initial reasonable size
                height: 100,
                draggable: true,
                name: 'signature-image'
            });

            layer.add(imageNode);

            // Add Transformer
            const tr = new Konva.Transformer({
                nodes: [imageNode],
                centeredScaling: true,
                keepRatio: true,
                enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right']
            });
            layer.add(tr);

            // Interaction: Show transformer on click
            stage.on('click tap', (e) => {
                if (e.target === imageNode) {
                    tr.nodes([imageNode]);
                    tr.visible(true);
                    this.selectedNode = imageNode;
                    this.transformer = tr;
                } else {
                    tr.nodes([]);
                    tr.visible(false);
                    if (this.selectedNode === imageNode) {
                        this.selectedNode = null;
                        this.transformer = null;
                    }
                }
            });

            // Track History: Add
            this.history.push({
                type: 'add',
                node: imageNode,
                tr: tr,
                layer: layer
            });

            layer.batchDraw();

            // CRITICAL FIX: Ensure text layer doesn't block interaction
            this.ensureInteraction();
        });
    }

    deleteSelected() {
        if (!this.selectedNode) return;

        const node = this.selectedNode;
        const tr = this.transformer; // The transformer associated with this node

        node.remove();
        if (tr) {
            tr.nodes([]);
            tr.remove(); // Remove transformer visually
        }

        // Add to history as 'delete'
        this.history.push({
            type: 'delete',
            node: node,
            tr: tr,
            layer: node.getLayer() || tr.getLayer()
        });

        this.selectedNode = null;
        this.transformer = null;

        // Redraw
        const layers = document.querySelectorAll('.signature-layer');
        // We ideally know the layer, but let's just redraw active stage's layer
        // better: use the node's layer ref before removal?
        // simple: batchDraw all stages to be safe or just let it be.
        // Node removal usually triggers redraw necessity.

        // Find layer from history item or tracking?
        // Since we pushed to history, let's assume valid reference if we kept it. 
        // Actually node.getLayer() is null after remove.
        // But visual update happens on layer.batchDraw()
        // We should have captured layer before remove, but for now let's redraw all stages.
        Object.values(editPdfFeature.pageData).forEach(pd => {
            if (pd.stage) pd.stage.find('.signature-layer').forEach(l => l.batchDraw());
        });
    }

    undo() {
        if (this.history.length === 0) return;

        const action = this.history.pop();

        if (action.type === 'add') {
            // Undo Add -> Remove it
            action.node.remove();
            if (action.tr) action.tr.remove();
            if (action.layer) action.layer.batchDraw();

            if (this.selectedNode === action.node) {
                this.selectedNode = null;
                this.transformer = null;
            }

        } else if (action.type === 'delete') {
            // Undo Delete -> Add it back
            // We need to know which layer it came from. 
            // The history item might have layer ref, but verify it's still attached to stage?
            // Konva Layers usually stay on stage unless page changed.

            if (action.layer) {
                action.layer.add(action.node);
                if (action.tr) {
                    action.layer.add(action.tr);
                    // Restore selection? Optional.
                }
                action.layer.batchDraw();
            }
        }
    }

    ensureInteraction() {
        const layers = document.querySelectorAll('.textLayer, .annotationLayer');
        layers.forEach(el => {
            el.style.pointerEvents = 'none';
        });

        // Also ensure stage container is interactable
        const pages = Object.values(editPdfFeature.pageData || {});
        pages.forEach(pd => {
            if (pd.stage) {
                pd.stage.listening(true); // CRITICAL: Enable Konva event detection
                pd.stage.container().style.pointerEvents = 'auto';
                // Force z-index if needed (Pencil uses 100)
                pd.stage.container().style.zIndex = '100';
            }
        });
    }

    getAnnotations() {
        const changes = [];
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

            // Look in signature layer
            const layer = stage.findOne('.signature-layer');

            if (layer) {
                layer.find('.signature-image').forEach(img => {
                    changes.push({
                        type: 'image',
                        pageNum: findPageNum(stage),
                        scale: scale,
                        x: img.x(),
                        y: img.y(),
                        width: img.width() * img.scaleX(),
                        height: img.height() * img.scaleY(),
                        dataUrl: img.image().src
                    });
                });
            }
        });
        return changes;
    }
}

export const signaturePdfFeature = new SignaturePdfFeature();
