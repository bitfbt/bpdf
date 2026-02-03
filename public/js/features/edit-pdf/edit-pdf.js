import { viewer } from '../../core/viewer.js';
import { eventBus } from '../../core/events.js';

export class EditPdfFeature {
    constructor() {
        this.featureId = 'edit-pdf';
        this.sidebar = document.getElementById('fePropertySidebar');
        this.feEditTextBtn = document.getElementById('feEditTextBtn');
        this.currentMode = null;
        this.pageData = {}; // { pageNum: { stage, layer, rawItems, viewport, scale } }
        this.activePageNum = null;
        this.selectedNode = null;
        this.selectedBlock = null; // High-level block selection
        this.activeTextarea = null;
        this.activeCommit = null;
        this.props = {
            fontFamily: document.getElementById('propFontFamily'),
            fontSize: document.getElementById('propFontSize'),
            bold: document.getElementById('propBold'),
            italic: document.getElementById('propItalic'),
            underline: document.getElementById('propUnderline'),
            colorPalette: document.getElementById('propColorPalette'),
            deleteBtn: document.getElementById('propDeleteBtn'),
            backgroundColor: document.getElementById('propBackgroundColor') // New
        };

        // Undo/Redo History
        this.history = [];
        this.historyStep = -1;

        // Backend Extraction Data
        this.extractedLayers = null;
        this.currentFilename = null;

        this.init();
    }

    init() {
        this.bindPropertyEvents();

        if (this.feEditTextBtn) {
            this.feEditTextBtn.addEventListener('click', async () => {
                const newMode = (this.currentMode === 'edit') ? null : 'edit';

                if (newMode === 'edit') {
                    // Start Extraction
                    if (!this.extractedLayers) {
                        try {
                            const btn = this.feEditTextBtn;
                            const originalText = btn.innerHTML;
                            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';
                            btn.style.pointerEvents = 'none'; // Lock button

                            // Get filename
                            const filename = this.currentFilename || window.currentPdfFilename;
                            if (!filename) {
                                alert("No file loaded!");
                                btn.innerHTML = originalText;
                                btn.style.pointerEvents = 'auto';
                                return;
                            }

                            // Call API
                            const response = await fetch('/api/pdf/extract-layers', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ filename })
                            });

                            if (!response.ok) throw new Error('Extraction failed');

                            const data = await response.json();
                            this.extractedLayers = data;

                            // Hybrid Strategy: We use the backend SVG as a "Virtual Background"
                            // No need to reload viewer with a new PDF. 
                            // We just switch mode.

                            // Success
                            btn.innerHTML = originalText;
                            btn.style.pointerEvents = 'auto';
                            this.setMode('edit');
                            eventBus.emit('feature-selected', 'edit-pdf');

                        } catch (e) {
                            console.error("Extraction error:", e);
                            alert("Failed to process PDF for editing.");
                            this.feEditTextBtn.innerHTML = '<i class="fas fa-edit"></i> Edit Text';
                            this.feEditTextBtn.style.pointerEvents = 'auto';
                        }
                    } else {
                        // Already extracted, just switch
                        this.setMode('edit');
                        eventBus.emit('feature-selected', 'edit-pdf');
                    }
                } else {
                    // Exit Edit Mode
                    // Do we reload OG PDF? Yes, probably better to show original.
                    // But for now, let's just switch mode.
                    this.setMode(null);
                }
            });
        }

        eventBus.on('feature-selected', (feature) => {
            if (feature !== 'edit-pdf') {
                this.setMode(null);
            }
        });

        // Key Listeners (Delete, Undo)
        document.addEventListener('keydown', (e) => {
            if (this.currentMode !== 'edit') return;
            const isInput = document.activeElement.tagName === 'TEXTAREA' || document.activeElement.tagName === 'INPUT';

            // Delete
            if ((e.key === 'Delete' || e.key === 'Backspace') && !isInput) {
                if (this.selectedNode) this.deleteSelected();
            }

            // Undo (Ctrl+Z)
            if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !isInput) {
                e.preventDefault();
                this.undo();
            }
        });

        // Listen for Reset / New File
        eventBus.on('file-loaded', async (data) => {
            console.log('EditPdfFeature: New file loaded, resetting.');
            this.pageData = {};
            this.selectedNode = null;
            this.history = [];
            this.historyStep = -1;
            this.extractedLayers = null;
        });

        // CRITICAL: Listen for page render to attach overlay
        eventBus.on('page-rendered', (data) => {
            // data: { pageNum, scale, viewport, pageContainer, pdfPage }
            console.log(`EditPdfFeature: Page ${data.pageNum} rendered. Attaching...`);
            this.attachToPage(data);
        });

        // Listen for server filename (needed for extraction)
        eventBus.on('file-uploaded', (data) => {
            console.log('EditPdfFeature: Server filename received:', data.filename);
            this.currentFilename = data.filename;
        });
    }

    // --- History / Undo System ---

    snapshot(node) {
        if (!node) return null;
        const patchId = node.getAttr('patchId');
        const layer = node.getLayer();
        const patch = layer ? layer.children.find(c => c._id === patchId) : null;

        return {
            text: node.text(),
            x: node.x(),
            y: node.y(),
            fontSize: node.fontSize(),
            fontFamily: node.fontFamily(),
            fill: node.fill(),
            fontStyle: node.fontStyle(),
            opacity: node.opacity(),
            visible: node.visible(),
            isDirty: node.getAttr('isDirty'),
            patchOpacity: patch ? patch.opacity() : 0
        };
    }

    recordAction(node, beforeState, afterState) {
        // If we are in middle of history, slice it
        if (this.historyStep < this.history.length - 1) {
            this.history = this.history.slice(0, this.historyStep + 1);
        }
        this.history.push({
            node: node,
            before: beforeState,
            after: afterState
        });
        this.historyStep++;
    }

    undo() {
        if (this.historyStep < 0) return;

        const action = this.history[this.historyStep];
        this.restoreState(action.node, action.before);
        this.historyStep--;

        // Select the undone node for clarity?
        // if(action.node.visible()) this.selectNode(action.node, action.node.getStage());
    }

    restoreState(node, state) {
        if (!node || !state) return;

        node.text(state.text);
        node.x(state.x);
        node.y(state.y);
        node.fontSize(state.fontSize);
        node.fontFamily(state.fontFamily);
        node.fill(state.fill);
        node.fontStyle(state.fontStyle);
        node.opacity(state.opacity);
        node.visible(state.visible);
        node.setAttr('isDirty', state.isDirty);

        const patchId = node.getAttr('patchId');
        const layer = node.getLayer();
        if (layer) {
            const patch = layer.children.find(c => c._id === patchId);
            if (patch) patch.opacity(state.patchOpacity);
            layer.batchDraw();
        }
    }

    bindPropertyEvents() {
        // ... (existing bindings)

        this.props.deleteBtn?.addEventListener('click', () => {
            this.deleteSelected();
        });

        // Background Color Binding
        if (this.props.backgroundColor) {
            this.props.backgroundColor.addEventListener('input', (e) => {
                if (this.selectedNode) {
                    const color = e.target.value;
                    const patchId = this.selectedNode.getAttr('patchId');
                    const patch = this.selectedNode.getLayer().children.find(c => c._id === patchId);

                    if (patch) {
                        patch.fill(color);
                        patch.getLayer().batchDraw();
                    }

                    // Store as attr
                    this.selectedNode.setAttr('backgroundColor', color);
                    this.markAsDirty(this.selectedNode, patch);
                }
            });
        }

        // Simple bindings to update selected node
        const updateNode = (attr, val) => {
            if (!this.selectedNode) return;

            const before = this.snapshot(this.selectedNode); // Capture before

            this.selectedNode.setAttr(attr, val);
            this.pageData[this.activePageNum].layer.batchDraw();

            // Mark dirty handles visibility stuff, so we call it, then capture after
            this.markAsDirty(this.selectedNode);

            const after = this.snapshot(this.selectedNode); // Capture after
            this.recordAction(this.selectedNode, before, after);
        };

        this.props.fontSize?.addEventListener('change', (e) => {
            updateNode('fontSize', parseInt(e.target.value));
        });

        this.props.fontFamily?.addEventListener('change', (e) => {
            updateNode('fontFamily', e.target.value);
        });

        this.props.bold?.addEventListener('click', () => {
            if (!this.selectedNode) return;
            const cur = this.selectedNode.fontStyle();
            updateNode('fontStyle', cur.includes('bold') ? 'normal' : 'bold');
        });

        this.props.italic?.addEventListener('click', () => {
            if (!this.selectedNode) return;
            // Konva handling for bold italic is distinct, simplified here
            const cur = this.selectedNode.fontStyle();
            updateNode('fontStyle', cur.includes('italic') ? 'normal' : 'italic');
        });

        if (this.props.colorPalette) {
            this.props.colorPalette.querySelectorAll('.color-swatch').forEach(swatch => {
                swatch.addEventListener('click', (e) => {
                    updateNode('fill', e.target.dataset.color);
                });
            });
        }
    }

    setMode(mode) {
        console.log(`EditPdfFeature: setMode('${mode}')`);
        this.currentMode = mode;
        if (this.feEditTextBtn) {
            this.feEditTextBtn.classList.toggle('active', mode === 'edit');
        }

        // Show/Hide stages or enable interactions
        Object.values(this.pageData).forEach(async pd => {
            const { stage, layer, pageContainer, pdfPage, viewport, scale } = pd;

            stage.listening(mode === 'edit');
            stage.container().style.pointerEvents = mode === 'edit' ? 'auto' : 'none';

            if (mode === 'edit') {
                this.sidebar.classList.remove('hidden');
                layer.visible(true);
                stage.listening(true);

                // SVG Layer Strategy: Hide Canvas, Show SVG
                const canvas = pageContainer.querySelector('canvas');
                // Use visibility:hidden to preserve container height! display:none collapses it.
                if (canvas) canvas.style.visibility = 'hidden';

                // Ensure SVG is rendered if missing (first time switching to edit)
                if (!pageContainer.querySelector('svg')) {
                    await this.renderSvgLayer(pdfPage, viewport, pageContainer);
                }

                // Ensure Text Scrape if missing (first time switching to edit)
                // Ensure Text Scrape if missing (first time switching to edit)
                // Check if we have text nodes (transformer is usually present)
                const textNodes = layer.find('.pdf-text');
                const hasText = textNodes.length > 0;

                console.log(`EditPdfFeature: setMode check - Layer children: ${layer.children.length}, Text nodes: ${textNodes.length}`);

                if (!hasText) {
                    console.log(`EditPdfFeature: extracting text for page (late bind).`);
                    try {
                        await this.renderScrapedLayer(pdfPage, layer, scale, viewport, pageContainer, stage);
                        console.log('EditPdfFeature: renderScrapedLayer completed.');
                    } catch (err) {
                        console.error('EditPdfFeature: renderScrapedLayer failed:', err);
                    }
                } else {
                    console.log('EditPdfFeature: Text nodes already present, skipping scrape.');
                }

            } else {
                this.sidebar.classList.add('hidden');
                // View Mode: visual restoration
                layer.visible(false);
                stage.listening(false);

                // Show Canvas
                const canvas = pageContainer.querySelector('canvas');
                if (canvas) {
                    canvas.style.display = '';
                    canvas.style.visibility = ''; // Restore
                }

                // Hide or Remove SVG? 
                // Let's keep it but hide it? Or remove to be safe. 
                // Removing is safer to avoid z-index conflicts.
                const svg = pageContainer.querySelector('svg');
                if (svg) svg.remove(); // Re-render when switching back

                this.deselect();
            }
        });
    }

    /**
     * Groups text items... (omitted)
     */
    groupIntoTextBlocks(items, scale, viewportHeight) {
        // ... (omitted)
        return []; // Placeholder for replace tool context match if needed, but I'm replacing setMode and attachToPage mainly
    }

    async attachToPage({ pageContainer, pageNum, pdfPage, viewport, scale }) {
        this.activePageNum = pageNum;

        // ... existing setup ...

        // Create Stage Wrapper
        const stageDiv = document.createElement('div');
        stageDiv.style.position = 'absolute';
        stageDiv.style.top = '0';
        stageDiv.style.left = '0';
        stageDiv.style.width = '100%';
        stageDiv.style.height = '100%';
        stageDiv.style.zIndex = '100';
        stageDiv.style.pointerEvents = this.currentMode === 'edit' ? 'auto' : 'none';
        pageContainer.appendChild(stageDiv);

        const stage = new Konva.Stage({
            container: stageDiv,
            width: viewport.width,
            height: viewport.height,
        });

        const layer = new Konva.Layer();
        stage.add(layer);

        // Hide layer initially unless we are already in edit mode
        layer.visible(this.currentMode === 'edit');


        // SVG Layering Strategy - CONDITIONAL
        if (this.currentMode === 'edit') {
            // 1. Hide the Canvas (Original Raster)
            const canvas = pageContainer.querySelector('canvas');
            if (canvas) canvas.style.visibility = 'hidden';

            // 2. Render SVG Background (Clean)
            await this.renderSvgLayer(pdfPage, viewport, pageContainer);

            // 3. Render Editable Text Layer
            console.log(`EditPdfFeature: extracting text for page ${pageNum}.`);
            await this.renderScrapedLayer(pdfPage, layer, scale, viewport, pageContainer, stage);
        }

        // Transformer
        this.transformer = new Konva.Transformer({
            enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'middle-left', 'middle-right', 'top-center', 'bottom-center'],
            anchorCornerRadius: 2,
            anchorSize: 8,
            anchorStroke: '#0066cc',
            anchorFill: '#0096fd',
            boundBoxFunc: (oldBox, newBox) => {
                if (newBox.width < 20 || newBox.height < 10) return oldBox;
                return newBox;
            }
        });
        layer.add(this.transformer);

        this.pageData[pageNum] = {
            stage,
            layer,
            pageContainer, // STORED for toggle logic
            pdfPage,       // STORED for late render
            viewport,      // STORED for late render
            scale,         // STORED for late render
            rawItems: []
        };

        // Set default listening state
        stage.listening(this.currentMode === 'edit');
    }

    async renderSvgLayer(pdfPage, viewport, pageContainer) {
        const pageNum = this.activePageNum;
        if (!this.extractedLayers || !this.extractedLayers.layers) return;

        const layerData = this.extractedLayers.layers.find(l => l.page === pageNum);
        if (!layerData || !layerData.svg) return;

        // Parse SVG String from Backend
        const parser = new DOMParser();
        const doc = parser.parseFromString(layerData.svg, 'image/svg+xml');
        const svg = doc.documentElement;

        // Filter out TEXT elements
        // Text in PyMuPDF SVG is usually in <text> tags or <use> referencing glyphs.
        // We want to remove all text to show only background.
        const textElements = svg.querySelectorAll('text, tspan, use[href^="#g"]'); // Heuristic for glyphs
        textElements.forEach(el => el.remove());

        // Style to fit container
        svg.style.width = '100%';
        svg.style.height = '100%';
        svg.style.position = 'absolute';
        svg.style.top = '0';
        svg.style.left = '0';
        svg.style.zIndex = '0';


        // Ensure responsive scaling if SVG has fixed width/height attributes
        svg.setAttribute('width', '100%');
        svg.setAttribute('height', '100%');

        // Remove existing
        const existingSvg = pageContainer.querySelector('svg');
        if (existingSvg) existingSvg.remove();

        pageContainer.prepend(svg);
    }

    renderExtractedLayer(items, layer, scale, stage) {
        items.forEach(item => {
            const x = item.x * scale;
            const y = item.y * scale;
            const fontSize = item.fontSize * scale;

            // Font Mapping
            let fontFamily = 'Helvetica';
            if (item.fontName) {
                const lower = item.fontName.toLowerCase();
                if (lower.includes('bold')) fontFamily = 'Helvetica';
                if (lower.includes('times')) fontFamily = 'Times New Roman';
                if (lower.includes('arial')) fontFamily = 'Arial';
            }

            const textNode = new Konva.Text({
                x: x,
                y: y,
                text: item.text,
                fontSize: fontSize,
                fontFamily: fontFamily,
                fill: item.color || '#000000',
                opacity: 1,
                draggable: true,
                name: 'pdf-text',
                hitStrokeWidth: 0
            });

            // Width Adjustment
            if (item.width) {
                const pdfWidth = item.width * scale;
                if (pdfWidth > textNode.width()) {
                    textNode.width(pdfWidth);
                    textNode.wrap('none');
                }
            }

            // Custom hit func for better selection
            textNode.hitFunc(function (context) {
                context.beginPath();
                context.rect(0, 0, this.width(), this.height());
                context.closePath();
                context.fillStrokeShape(this);
            });

            textNode.setAttr('originalPatchX', item.x * scale);
            textNode.setAttr('originalPatchY', item.y * scale);
            textNode.setAttr('originalPatchWidth', item.width * scale);
            textNode.setAttr('originalPatchHeight', item.height * scale);

            // Set extracted flag
            textNode.setAttr('isExtracted', true);
            textNode.setAttr('originalText', item.text);
            textNode.setAttr('backgroundColor', null);

            // Add Events
            this.addTextNodeEvents(textNode, stage);

            layer.add(textNode);
        });
        layer.batchDraw();
    }

    async renderScrapedLayer(pdfPage, layer, scale, viewport, pageContainer, stage) {
        let textContent;
        try {
            textContent = await pdfPage.getTextContent();
        } catch (e) {
            console.error('EditPdfFeature: Failed to get text content', e);
            return;
        }

        const styles = textContent.styles;

        // Process Items
        textContent.items.forEach((item, idx) => {
            const x = item.transform[4] * scale;
            const y = viewport.height - (item.transform[5] * scale);

            const fontSize = Math.sqrt(item.transform[0] * item.transform[0] + item.transform[1] * item.transform[1]);
            const scaledFontSize = fontSize * scale;

            // Resolve Font Family
            let fontFamily = 'Helvetica'; // Default
            let fontName = item.fontName;
            if (styles && styles[item.fontName]) {
                const fontData = styles[item.fontName];
                if (fontData.name) fontName = fontData.name;
                else if (fontData.fontFamily) fontName = fontData.fontFamily;
            }
            fontFamily = this.mapFontFamily(fontName);

            const textNode = new Konva.Text({
                x: x,
                y: y - scaledFontSize,
                text: item.str,
                fontSize: scaledFontSize,
                fontFamily: fontFamily,
                fill: '#000000',
                opacity: 1, // Visible by default
                draggable: true,
                name: 'pdf-text',
                hitStrokeWidth: 0
            });

            // Add custom hit function for easier selection
            textNode.hitFunc(function (context) {
                context.beginPath();
                context.rect(0, 0, this.width(), this.height());
                context.closePath();
                context.fillStrokeShape(this);
            });

            // Width Correction
            const pdfWidth = item.width ? (item.width * scale) + 2 : 0;
            const finalWidth = Math.max(textNode.width(), pdfWidth);
            if (finalWidth > textNode.width()) textNode.width(finalWidth);

            // Legacy Patch Logic
            // AGGRESSIVE FIX: Tightly crop the redaction box to avoid the line above.
            // Text in tables is very dense. We'd rather leave a tiny bit of the current line's "dust"
            // than delete the line above.
            const horizontalPadding = 1;
            const verticalPadding = 0; // No extra padding above/below
            const safeHeightFactor = 0.70; // Only cover lower 70% of the calculated font height
            const topMarginOffset = 2; // Push the top edge DOWN by 2 pixels explicitly

            // Calculate "Redaction Box" dimensions
            // original Y is approx baseline. 
            // We calculate height based on factor.
            const effectiveHeight = scaledFontSize * safeHeightFactor;

            const patchX = x - horizontalPadding;
            // patchY: Start from baseline (y), go up by height. 
            // We SUBTRACT height to go up. 
            // We ADD topMarginOffset to move the start point DOWN.
            const patchY = y - effectiveHeight + topMarginOffset;

            const patchWidth = finalWidth + (horizontalPadding * 2);
            const patchHeight = effectiveHeight + (verticalPadding * 2);

            // Store original data & metadata
            textNode.setAttr('originalPatchX', patchX);
            textNode.setAttr('originalPatchY', patchY);
            textNode.setAttr('originalPatchWidth', patchWidth);
            textNode.setAttr('originalPatchHeight', patchHeight);

            textNode.setAttr('isExtracted', true);
            textNode.setAttr('originalText', item.str);
            textNode.setAttr('backgroundColor', null);

            this.addTextNodeEvents(textNode, stage);
            layer.add(textNode);
        });

        layer.batchDraw();
        console.log('EditPdfFeature: renderScrapedLayer finished drawing.');
    }

    addTextNodeEvents(textNode, stage) {
        // Highlight on hover
        textNode.on('mouseenter', () => {
            if (this.currentMode === 'edit') document.body.style.cursor = 'text';
        });
        textNode.on('mouseleave', () => {
            document.body.style.cursor = 'default';
        });

        // Click / Select
        textNode.on('click tap', (e) => {
            if (this.currentMode !== 'edit') return;
            e.cancelBubble = true;
            this.selectNode(textNode, stage);
        });

        // Double Click / Edit
        textNode.on('dblclick', (e) => {
            if (this.currentMode !== 'edit') return;
            e.cancelBubble = true;
            this.editNode(textNode, stage);
        });

        // Drag History
        let dragStartSnapshot = null;
        textNode.on('dragstart', () => {
            if (this.currentMode === 'edit') dragStartSnapshot = this.snapshot(textNode);
        });
        textNode.on('dragend', () => {
            if (this.currentMode === 'edit' && dragStartSnapshot) {
                // If there is a patch, mark it dirty?
                // For extracted nodes, patchId is probably null/undefined, which is fine.
                const patchId = textNode.getAttr('patchId');
                const layer = textNode.getLayer();
                const patch = patchId ? layer.children.find(c => c._id === patchId) : null;

                this.markAsDirty(textNode, patch);

                const after = this.snapshot(textNode);
                this.recordAction(textNode, dragStartSnapshot, after);
            }
        });

        // Transform (Resize)
        textNode.on('transform', () => {
            // Resize changes container width, not scale
            const newWidth = Math.max(textNode.width() * textNode.scaleX(), 20);
            textNode.width(newWidth);
            textNode.scaleX(1);
            textNode.scaleY(1);

            // Patch logic:
            // For extracted layer, there is no patch, so this is fine.
            // For scraped layer, patch stays at original position (handled by originalPatch* attrs during save).
        });
    }


    // Select a text block
    selectTextBlock(blockBoundary, block, stage, layer) {
        // Deselect previous block
        if (this.selectedBlock) {
            this.selectedBlock.stroke('#0096fd');
            this.selectedBlock.strokeWidth(1.5);
            this.selectedBlock.fill('transparent');
        }

        this.selectedBlock = blockBoundary;
        this.selectedNode = blockBoundary;

        // Highlight selected block
        blockBoundary.stroke('#0066cc');
        blockBoundary.strokeWidth(2);
        blockBoundary.fill('rgba(0, 150, 253, 0.08)');

        // Attach transformer
        this.transformer.nodes([blockBoundary]);
        this.transformer.show();
        this.transformer.moveToTop();

        // Update sidebar with block info
        if (this.props.fontSize) {
            this.props.fontSize.value = Math.round(block.fontSize);
        }

        layer.batchDraw();
    }

    // Edit text block with textarea overlay
    editTextBlock(blockBoundary, block, stage, layer) {
        const bounds = block.bounds;
        const stageBox = stage.container().getBoundingClientRect();

        // Create textarea for editing
        const textarea = document.createElement('textarea');
        document.body.appendChild(textarea);

        textarea.value = block.text;
        textarea.style.position = 'absolute';
        textarea.style.zIndex = '9999';
        textarea.style.top = (stageBox.top + bounds.y + window.scrollY) + 'px';
        textarea.style.left = (stageBox.left + bounds.x + window.scrollX) + 'px';
        textarea.style.width = bounds.width + 'px';
        textarea.style.height = Math.max(bounds.height, 30) + 'px';
        textarea.style.minWidth = '100px';
        textarea.style.minHeight = '30px';
        textarea.style.fontSize = block.fontSize + 'px';
        textarea.style.fontFamily = 'Arial, Helvetica, sans-serif';
        textarea.style.border = '2px solid #0096fd';
        textarea.style.borderRadius = '3px';
        textarea.style.padding = '4px';
        textarea.style.background = '#ffffff';
        textarea.style.outline = 'none';
        textarea.style.resize = 'both';
        textarea.style.overflow = 'auto';
        textarea.style.lineHeight = '1.3';
        textarea.style.color = '#000000';
        textarea.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.15)';

        // Hide block boundary while editing
        blockBoundary.hide();
        this.transformer.hide();
        layer.batchDraw();

        this.activeTextarea = textarea;
        textarea.focus();
        textarea.select();

        const self = this;

        const cleanup = () => {
            if (self.activeTextarea === textarea) {
                self.activeTextarea = null;
            }
            if (textarea.parentNode) {
                textarea.parentNode.removeChild(textarea);
            }
            window.removeEventListener('mousedown', handleOutsideClick);
            blockBoundary.show();
            self.transformer.show();
            layer.batchDraw();
        };

        const commit = () => {
            const newText = textarea.value;
            if (newText !== block.text) {
                // Mark the block as dirty
                blockBoundary.setAttr('updatedText', newText);
                blockBoundary.setAttr('isDirty', true);

                // Also mark underlying text items as dirty
                block.items.forEach(item => {
                    const nodes = layer.find('.pdf-text');
                    nodes.forEach(node => {
                        if (node.getAttr('originalText') === item.text) {
                            node.setAttr('isDirty', true);
                        }
                    });
                });
            }
            cleanup();
        };

        const handleOutsideClick = (e) => {
            if (!textarea.contains(e.target)) {
                commit();
            }
        };

        textarea.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                cleanup();
            }
        });

        setTimeout(() => {
            window.addEventListener('mousedown', handleOutsideClick);
        }, 100);
    }

    mapFontFamily(pdfFontName) {
        if (!pdfFontName) return 'Helvetica';
        const lower = pdfFontName.toLowerCase();

        // Common PDF font substring matching
        if (lower.includes('times') || lower.includes('serif')) return 'Times New Roman';
        if (lower.includes('courier') || lower.includes('mono')) return 'Courier New';
        if (lower.includes('arial') || lower.includes('helvetica') || lower.includes('sans')) return 'Arial';

        // Default mapping if ambiguous
        return 'Helvetica';
    }

    logToServer(level, message, details) {
        fetch('/api/log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ level, message, details })
        }).catch(err => console.error('Logging failed', err));
    }

    selectNode(node, stage) {
        this.selectedNode = node;
        this.transformer.nodes([node]);
        // Do NOT reveal text on simple selection, only bounding box.
        // Unless it's already dirty.

        // Sync Sidebar
        if (this.props.fontSize) this.props.fontSize.value = Math.round(node.fontSize());
        if (this.props.fontFamily) this.props.fontFamily.value = node.fontFamily();

        // Sync Background Color (Default white)
        if (this.props.backgroundColor) {
            const bg = node.getAttr('backgroundColor') || '#ffffff';
            this.props.backgroundColor.value = bg;
        }

        stage.batchDraw();
    }

    deselect() {
        this.selectedNode = null;

        // Reset selected block styling
        if (this.selectedBlock) {
            this.selectedBlock.stroke('#0096fd');
            this.selectedBlock.strokeWidth(1.5);
            this.selectedBlock.fill('transparent');
            this.selectedBlock = null;
        }

        if (this.transformer) this.transformer.nodes([]);
    }

    editNode(textNode, stage) {
        // Snapshot before edit
        const beforeState = this.snapshot(textNode);

        // Find associated patch
        const patchId = textNode.getAttr('patchId');
        const layer = stage.getLayers()[0];
        const patch = layer.children.find(c => c._id === patchId);

        if (patch) patch.opacity(1);

        // Hide text node because we show textarea
        textNode.hide();
        this.transformer.hide();
        stage.draw();

        // Create textarea
        const textPosition = textNode.absolutePosition();
        const stageBox = stage.container().getBoundingClientRect();

        const areaPosition = {
            x: stageBox.left + textPosition.x + window.scrollX,
            y: stageBox.top + textPosition.y + window.scrollY,
        };

        const textarea = document.createElement('textarea');
        document.body.appendChild(textarea);

        textarea.value = textNode.text();
        textarea.style.position = 'absolute';
        textarea.style.zIndex = '9999';
        textarea.style.top = areaPosition.y + 'px';
        textarea.style.left = areaPosition.x + 'px';
        textarea.style.width = textNode.width() - textNode.padding() * 2 + 'px';
        textarea.style.height = textNode.height() - textNode.padding() * 2 + 5 + 'px';
        textarea.style.fontSize = textNode.fontSize() + 'px';
        textarea.style.border = '1px dashed #ccc'; // Visual help
        textarea.style.padding = '0px';
        textarea.style.margin = '0px';
        textarea.style.overflow = 'hidden';
        textarea.style.background = 'white'; // White background to cover original
        textarea.style.outline = 'none';
        textarea.style.resize = 'none';
        textarea.style.lineHeight = textNode.lineHeight();
        textarea.style.fontFamily = textNode.fontFamily();
        textarea.style.transformOrigin = 'left top';
        textarea.style.textAlign = textNode.align();
        textarea.style.color = 'black';

        this.activeTextarea = textarea; // Track active textarea

        textarea.focus();

        const removeTextarea = () => {
            if (this.activeTextarea === textarea) {
                this.activeTextarea = null;
                this.activeCommit = null;
            }

            if (textarea.parentNode) textarea.parentNode.removeChild(textarea);
            window.removeEventListener('click', handleOutsideClick);

            textNode.show();
            this.transformer.show();
            this.transformer.forceUpdate();
            stage.draw();
        };

        const commitChange = () => {
            const newVal = textarea.value;
            if (newVal !== beforeState.text) { // Check against original content
                textNode.text(newVal);
                this.markAsDirty(textNode, patch);

                // Record History
                const afterState = this.snapshot(textNode);
                this.recordAction(textNode, beforeState, afterState);
            } else {
                if (patch && !textNode.getAttr('isDirty')) {
                    patch.opacity(0); // Cancel edit
                }
            }
            removeTextarea();
        };

        this.activeCommit = commitChange; // Expose commit function


        const handleOutsideClick = (e) => {
            if (e.target !== textarea) {
                commitChange();
            }
        };

        textarea.addEventListener('keydown', (e) => {
            if (e.keyCode === 13 && !e.shiftKey) {
                commitChange();
            }
        });

        setTimeout(() => {
            window.addEventListener('click', handleOutsideClick);
        });
    }

    deleteSelected() {
        if (!this.selectedNode) return;

        const node = this.selectedNode;
        const beforeState = this.snapshot(node); // Capture before

        const layer = node.getLayer();
        const patchId = node.getAttr('patchId');
        // Find patch
        const patch = layer.children.find(c => c._id === patchId);

        // Logic: To "delete", we must HIDE the original text (show patch) AND remove our text node content (or hide it).
        // We set text to empty string so save logic sees it as "replace with empty".
        node.text("");

        // We must mark it as dirty so it gets saved
        this.markAsDirty(node, patch);

        // Visually hide the node (it's empty text anyway, but let's be sure)
        // transformer update
        this.deselect();
        node.visible(false);
        // Note: markAsDirty sets visible(true) usually. We need to override or handle empty text specially in markAsDirty?
        // Actually, markAsDirty sets opacity(1).
        // If text is "", opacity 1 is fine (invisible).
        // BUT we need the PATCH to be visible.

        if (patch) patch.opacity(1);

        // Force redraw
        layer.batchDraw();

        const afterState = this.snapshot(node); // Capture after
        this.recordAction(node, beforeState, afterState);
    }

    markAsDirty(node, patch) {
        node.setAttr('isDirty', true);
        node.opacity(1); // Show our text

        // If patch wasn't passed, try to find it
        if (!patch) {
            const patchId = node.getAttr('patchId');
            if (patchId && node.getLayer()) {
                patch = node.getLayer().children.find(c => c._id === patchId);
            }
        }

        // Show the patch to cover the original PDF text.
        // This prevents the "double text" issue when editing/dragging.
        // The patch uses white (#ffffff) by default but the saved PDF uses the
        // node's backgroundColor attribute if set.
        if (patch) {
            const bgColor = node.getAttr('backgroundColor') || '#ffffff';
            patch.fill(bgColor);
            patch.opacity(1); // Show masking patch
            patch.listening(false);
        }
    }

    snapshot(node) {
        if (!node) return null;
        const patchId = node.getAttr('patchId');
        const layer = node.getLayer();
        const patch = layer ? layer.children.find(c => c._id === patchId) : null;

        return {
            text: node.text(),
            x: node.x(),
            y: node.y(),
            fontSize: node.fontSize(),
            fontFamily: node.fontFamily(),
            fill: node.fill(),
            backgroundColor: node.getAttr('backgroundColor') || '#ffffff', // Capture background
            fontStyle: node.fontStyle(),
            opacity: node.opacity(),
            visible: node.visible(),

            isDirty: node.getAttr('isDirty'),
            patchOpacity: patch ? patch.opacity() : 0
        };
    }

    getAnnotations() {
        // FORCE COMMIT any pending edits (e.g. user typed but clicked Save immediately)
        if (this.activeCommit) {
            console.log('Force committing pending edit before save...');
            this.activeCommit();
        }

        // Collect all 'dirty' nodes from all pages
        const changes = [];
        Object.keys(this.pageData).forEach(pageNum => {
            const pageData = this.pageData[pageNum];
            const layer = pageData.layer;
            const scale = pageData.scale || 1; // Get page scale

            layer.find('.pdf-text').forEach(node => {
                if (node.getAttr('isDirty')) {
                    // Extract visually wrapped lines
                    let finalString = node.text();
                    if (node.textArr && node.textArr.length > 0) {
                        finalString = node.textArr.map(line => line.text).join('\n');
                    }

                    changes.push({
                        type: 'text-replace',
                        pageNum: parseInt(pageNum),
                        scale: scale, // Include scale for coordinate conversion
                        text: finalString,
                        x: node.x(),
                        y: node.y(),
                        fontSize: node.fontSize(),
                        lineHeight: node.lineHeight(),
                        fontFamily: node.fontFamily(),
                        fontStyle: node.fontStyle(),
                        color: node.fill(),
                        originalTransform: node.getAttr('originalTransform'),
                        backgroundColor: node.getAttr('backgroundColor') || null,
                        redactionBox: {
                            x: node.getAttr('originalPatchX'),
                            y: node.getAttr('originalPatchY'),
                            width: node.getAttr('originalPatchWidth'),
                            height: node.getAttr('originalPatchHeight')
                        }
                    });
                }
            });
        });
        return changes;
    }
}

export const editPdfFeature = new EditPdfFeature();
