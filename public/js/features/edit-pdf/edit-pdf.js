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
        Object.values(this.pageData).forEach(pd => {
            pd.stage.listening(mode === 'edit');
            pd.stage.container().style.pointerEvents = mode === 'edit' ? 'auto' : 'none';
        });

        if (mode === 'edit') {
            this.sidebar.classList.remove('hidden');
            Object.values(this.pageData).forEach(pd => {
                pd.layer.visible(true);
                pd.stage.listening(true);
            });
        } else {
            this.sidebar.classList.add('hidden');
            // Keep visible so changes persist visually, but disable interaction
            Object.values(this.pageData).forEach(pd => {
                pd.layer.visible(true); // Changed from false to true
                pd.stage.listening(false);
            });
            this.deselect();
        }
    }

    /**
     * Groups text items into logical text blocks based on spatial proximity.
     * Creates clean, rectangle-bounded text regions for selection.
     */
    groupIntoTextBlocks(items, scale, viewportHeight) {
        if (!items || items.length === 0) return [];

        // Convert items to normalized format with bounds
        const normalizedItems = items.map((item, idx) => {
            const x = item.transform[4] * scale;
            const y = viewportHeight - (item.transform[5] * scale);
            const fontSize = Math.sqrt(
                item.transform[0] * item.transform[0] +
                item.transform[1] * item.transform[1]
            ) * scale;
            const width = (item.width || 0) * scale;
            const height = fontSize * 1.2;

            return {
                idx,
                item,
                x,
                y: y - fontSize, // Convert to top-left
                width: Math.max(width, 10),
                height,
                fontSize,
                text: item.str,
                fontName: item.fontName,
                right: x + Math.max(width, 10),
                bottom: y
            };
        }).filter(item => item.text.trim().length > 0); // Filter empty items

        if (normalizedItems.length === 0) return [];

        // Sort by Y position (top to bottom), then X (left to right)
        normalizedItems.sort((a, b) => {
            const yDiff = a.y - b.y;
            if (Math.abs(yDiff) < 5) return a.x - b.x;
            return yDiff;
        });

        // Group items into lines (same Y position within threshold)
        const lines = [];
        let currentLine = [normalizedItems[0]];
        let lineY = normalizedItems[0].y;

        for (let i = 1; i < normalizedItems.length; i++) {
            const item = normalizedItems[i];
            const yThreshold = Math.max(item.fontSize * 0.7, 8);

            if (Math.abs(item.y - lineY) <= yThreshold) {
                currentLine.push(item);
            } else {
                if (currentLine.length > 0) lines.push(currentLine);
                currentLine = [item];
                lineY = item.y;
            }
        }
        if (currentLine.length > 0) lines.push(currentLine);

        // Group lines into text blocks
        const textBlocks = [];
        let currentBlock = null;

        lines.forEach((line, lineIdx) => {
            // Calculate line bounds
            const lineMinX = Math.min(...line.map(i => i.x));
            const lineMaxX = Math.max(...line.map(i => i.right));
            const lineMinY = Math.min(...line.map(i => i.y));
            const lineMaxY = Math.max(...line.map(i => i.bottom));
            const lineFontSize = Math.max(...line.map(i => i.fontSize));

            if (currentBlock === null) {
                currentBlock = {
                    lines: [line],
                    minX: lineMinX,
                    maxX: lineMaxX,
                    minY: lineMinY,
                    maxY: lineMaxY,
                    fontSize: lineFontSize,
                    items: [...line]
                };
            } else {
                const yGap = lineMinY - currentBlock.maxY;
                const maxGap = currentBlock.fontSize * 1.8;

                // Check if margins are similar (within 30% of page width)
                const marginThreshold = 100;
                const marginDiff = Math.abs(lineMinX - currentBlock.minX);

                if (yGap > 0 && yGap < maxGap && marginDiff < marginThreshold) {
                    // Add to current block
                    currentBlock.lines.push(line);
                    currentBlock.minX = Math.min(currentBlock.minX, lineMinX);
                    currentBlock.maxX = Math.max(currentBlock.maxX, lineMaxX);
                    currentBlock.maxY = lineMaxY;
                    currentBlock.fontSize = Math.max(currentBlock.fontSize, lineFontSize);
                    currentBlock.items.push(...line);
                } else {
                    // Save current block and start new one
                    textBlocks.push(currentBlock);
                    currentBlock = {
                        lines: [line],
                        minX: lineMinX,
                        maxX: lineMaxX,
                        minY: lineMinY,
                        maxY: lineMaxY,
                        fontSize: lineFontSize,
                        items: [...line]
                    };
                }
            }
        });

        if (currentBlock && currentBlock.items.length > 0) {
            textBlocks.push(currentBlock);
        }

        // Convert to output format with clean bounds
        return textBlocks.map((block, idx) => ({
            id: idx,
            bounds: {
                x: block.minX - 2,
                y: block.minY - 2,
                width: block.maxX - block.minX + 4,
                height: block.maxY - block.minY + 4
            },
            items: block.items,
            text: block.lines.map(line =>
                line.sort((a, b) => a.x - b.x).map(i => i.text).join('')
            ).join('\n'),
            fontSize: block.fontSize
        }));
    }

    async attachToPage({ pageContainer, pageNum, pdfPage, viewport, scale }) {
        this.activePageNum = pageNum;

        // Check if we already have a stage for this page
        if (this.pageData[pageNum]) {
            // Reposition? Usually viewer clears container, so we might need to re-append or re-create
            // If viewer wipes innerHTML, we need to rebuild the Konva stage wrapper.
            // Let's assume we need to rebuild the Konva stage wrapper.
        }

        // Create Stage Wrapper
        const stageDiv = document.createElement('div');
        stageDiv.style.position = 'absolute';
        stageDiv.style.top = '0';
        stageDiv.style.left = '0';
        stageDiv.style.width = '100%';
        stageDiv.style.height = '100%';
        stageDiv.style.zIndex = '10'; // Above canvas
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


        // Also ensure the stageDiv knows about mode
        stageDiv.style.pointerEvents = this.currentMode === 'edit' ? 'auto' : 'none';

        // SVG Layering Strategy
        // 1. Initially show the Canvas (Original Raster)
        const canvas = pageContainer.querySelector('canvas');
        if (canvas) canvas.style.display = '';

        // 2. Render SVG Background (Clean) but keep it hidden initially or render lazily?
        // We will render it but maybe control visibility via CSS or Mode?
        // For now, let's render it but rely on setMode to toggle visibility.
        await this.renderSvgLayer(pageNum, viewport, pageContainer);

        // Hide SVG initially
        const svg = pageContainer.querySelector('svg');
        if (svg) svg.style.display = 'none';

        let rendered = false;

        if (this.extractedLayers && this.extractedLayers.layers) {
            const layerData = this.extractedLayers.layers.find(l => l.page === pageNum);
            if (layerData) {
                // console.log(`EditPdfFeature: Rendering extracted layer for page ${pageNum} with ${layerData.items.length} items.`);
                this.renderExtractedLayer(layerData.items, layer, scale, stage);
                rendered = true;
            }
        }

        if (!rendered) {
            console.log(`EditPdfFeature: Fallback to scraping for page ${pageNum}.`);
            await this.renderScrapedLayer(pdfPage, layer, scale, viewport, pageContainer, stage);
        }

        // Hide Konva Layer initially if not in edit mode
        if (this.currentMode !== 'edit') {
            stage.container().style.display = 'none';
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
            rawItems: [],
            viewport: viewport,
            scale: scale
        };

        // Set default listening state
        stage.listening(this.currentMode === 'edit');
    }

    async renderSvgLayer(pageNum, viewport, pageContainer) {
        // const pageNum = this.activePageNum; // FIX: Use passed pageNum argument
        if (!this.extractedLayers || !this.extractedLayers.layers) return;

        const layerData = this.extractedLayers.layers.find(l => l.page === pageNum);
        if (!layerData || !layerData.svg) return;

        // Parse SVG String from Backend
        const parser = new DOMParser();
        const doc = parser.parseFromString(layerData.svg, 'image/svg+xml');
        const svg = doc.documentElement;

        // Style to fit container
        svg.style.width = '100%';
        svg.style.height = '100%';
        svg.style.position = 'absolute';
        svg.style.top = '0';
        svg.style.left = '0';
        svg.style.zIndex = '0'; // FIX: Background Level

        // Ensure responsive scaling if SVG has fixed width/height attributes
        svg.setAttribute('width', '100%');
        svg.setAttribute('height', '100%');

        // Remove existing
        const existingSvg = pageContainer.querySelector('svg');
        if (existingSvg) existingSvg.remove();

        // FIX: Insert SVG as the FIRST child so it sits behind everything (Canvas/Konva).
        // This is safer than z-index selectors or appendChild.
        if (pageContainer.firstChild) {
            pageContainer.insertBefore(svg, pageContainer.firstChild);
        } else {
            pageContainer.appendChild(svg);
        }
    }

    renderExtractedLayer(items, layer, scale, stage) {
        layer.destroyChildren(); // Clear items to prevent duplicates
        this.transformer = null; // Force recreation of transformer
        console.log(`EditPdfFeature: Rendering ${items.length} items on page.`);

        // DEBUG: Big Red Transparent Overlay to check Z-Index
        // If this is visible, Konva is on top. If not, SVG is on top.
        const overlay = new Konva.Rect({
            x: 0,
            y: 0,
            width: stage.width() || 1000,
            height: stage.height() || 1000,
            fill: 'rgba(255, 0, 0, 0.3)', // Semi-transparent red
            listening: false
        });


        // DEBUG: Text Count
        const countText = new Konva.Text({
            x: 50,
            y: 80,
            text: `DEBUG: ${items.length} Items`,
            fontSize: 24,
            fill: 'red',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            stroke: 'white',
            strokeWidth: 2
        });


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

            const text = new Konva.Text({
                x: x,
                y: y,
                text: item.text,
                fontSize: fontSize,
                fontFamily: fontFamily,
                fill: item.color || '#000000', // Restore original color
                draggable: true,
                name: 'pdf-text',
                hitStrokeWidth: 0
            });

            // Store original dimensions for Backend Redaction
            text.setAttr('originalPatchX', item.x);
            text.setAttr('originalPatchY', item.y);
            text.setAttr('originalPatchWidth', item.width);
            text.setAttr('originalPatchHeight', item.height);



            // Add events
            this.addTextNodeEvents(text, stage);

            layer.add(text);
        });

        // Ensure layer is visible
        layer.show();
        layer.batchDraw();
    }




    async renderScrapedLayer(pdfPage, layer, scale, viewport, pageContainer, stage) {
        // Get Text Content
        const textContent = await pdfPage.getTextContent();
        const styles = textContent.styles; // Get styles map


        // Process Items
        textContent.items.forEach(item => {
            // pdf.js coords: x, y is bottom-left. Konva is top-left.
            const x = item.transform[4] * scale;
            const y = viewport.height - (item.transform[5] * scale); // flip y

            // Adjust y for font size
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
                opacity: 1, // Visible by default for seamless editing
                draggable: true,
                name: 'pdf-text',
                hitStrokeWidth: 0
            });

            // Add custom hit function
            textNode.hitFunc(function (context) {
                context.beginPath();
                context.rect(0, 0, this.width(), this.height());
                context.closePath();
                context.fillStrokeShape(this);
            });

            // Width Correction (Legacy Logic)
            const pdfWidth = item.width ? (item.width * scale) + 2 : 0;
            const finalWidth = Math.max(textNode.width(), pdfWidth);
            if (finalWidth > textNode.width()) textNode.width(finalWidth);

            // Legacy Patch Logic REMOVED for Client-Side Text Suppression
            // We no longer create a visual patch because the background is rendered without text.
            const padding = 1;

            // Calculate "Redaction Box" dimensions for saving (to tell server what to remove)
            const patchX = x - padding;
            const patchY = y - scaledFontSize - padding;
            const patchWidth = finalWidth + (padding * 2);
            const patchHeight = textNode.height() + (padding * 2);

            // Store original data & metadata
            textNode.setAttr('originalText', item.str);
            textNode.setAttr('originalTransform', item.transform);
            textNode.setAttr('originalWidth', finalWidth);
            textNode.setAttr('patchId', null); // No patch object
            textNode.setAttr('basePadding', padding);

            // Set background color attribute for save logic (can be null for transparent)
            textNode.setAttr('backgroundColor', null);

            // Store ORIGINAL Patch layout for robust saving
            textNode.setAttr('originalPatchX', patchX);
            textNode.setAttr('originalPatchY', patchY);
            textNode.setAttr('originalPatchWidth', patchWidth);
            textNode.setAttr('originalPatchHeight', patchHeight);

            textNode.wrap('word');

            // Shared Event Binding
            this.addTextNodeEvents(textNode, stage);

            layer.add(textNode);
        });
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
        if (this.sidebar) this.sidebar.classList.add('hidden');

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

    setMode(mode) {
        this.currentMode = mode;
        console.log(`EditPdfFeature: Mode set to ${mode}`);

        // Update UI logic (cursor, selection) is handled in event listeners

        // Toggle Canvas/SVG Visibility for "Magic View"
        Object.keys(this.pageData).forEach(pageNum => {
            const pageData = this.pageData[pageNum];
            const pageContainer = pageData.stage.container().parentNode; // Get .page container
            const canvas = pageContainer.querySelector('canvas');
            let svg = pageContainer.querySelector('svg');
            const stageContainer = pageData.stage.container();

            if (mode === 'edit') {
                // Check if Magic Layers are missing (Lazy Render)
                if (!svg && this.extractedLayers) {
                    // console.log(`EditPdfFeature: Lazy rendering magic layers for page ${pageNum}`);
                    this.renderSvgLayer(parseInt(pageNum), pageData.viewport, pageContainer);
                    svg = pageContainer.querySelector('svg'); // Refresh ref

                    // Render Text Overlay if Layer is empty-ish (not checking strictly but assuming initial load)
                    if (this.extractedLayers.layers) {
                        const lData = this.extractedLayers.layers.find(l => l.page == pageNum);
                        if (lData) {
                            this.renderExtractedLayer(lData.items, pageData.layer, pageData.scale, pageData.stage);
                        }
                    }
                }

                // Enter "Magic View": Hide Canvas, Show SVG & Text Layer
                if (canvas) canvas.style.display = 'none';
                if (svg) svg.style.display = 'block';

                // FIX: Ensure Konva Container is positioned to stack on top of SVG
                stageContainer.style.display = 'block';
                stageContainer.style.position = 'absolute';
                stageContainer.style.top = '0';
                stageContainer.style.left = '0';
                stageContainer.style.zIndex = '100'; // Top Layer
                stageContainer.style.pointerEvents = 'auto'; // Force input

                pageData.layer.show();
                this.pageData[pageNum].stage.listening(true);
            } else {
                // Exit "Magic View": Show Canvas, Hide SVG & Text Layer
                if (canvas) canvas.style.display = '';
                if (svg) svg.style.display = 'none';
                stageContainer.style.display = 'none';
                stageContainer.style.zIndex = ''; // Reset
                pageData.layer.hide();
                this.pageData[pageNum].stage.listening(false);
                this.deselect();
            }
        });

        // Update Button State
        if (this.feEditTextBtn) {
            if (mode === 'edit') {
                this.feEditTextBtn.classList.add('active');
                this.feEditTextBtn.style.backgroundColor = '#e8f0fe'; // Visual cue
                this.feEditTextBtn.style.color = '#1a73e8';
            } else {
                this.feEditTextBtn.classList.remove('active');
                this.feEditTextBtn.style.backgroundColor = '';
                this.feEditTextBtn.style.color = '';
            }
        }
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
    // Select a single text node
    selectNode(textNode, stage) {
        // Init Transformer if missing
        if (!this.transformer) {
            this.transformer = new Konva.Transformer({
                nodes: [],
                centeredScaling: true,
                rotationSnaps: [0, 90, 180, 270],
                anchorSize: 10,
                borderStroke: '#0066cc',
                anchorStroke: '#0066cc',
                anchorFill: '#ffffff'
            });
        }

        const layer = textNode.getLayer();
        if (this.transformer.getLayer() !== layer) {
            if (this.transformer.getLayer()) this.transformer.remove();
            layer.add(this.transformer);
        }
        // Deselect previous
        if (this.selectedNode && this.selectedNode !== textNode) {
            // Optional cleanup
        }

        this.selectedNode = textNode;
        if (this.sidebar) this.sidebar.classList.remove('hidden');

        // Attach transformer
        this.transformer.nodes([textNode]);
        this.transformer.show();
        this.transformer.moveToTop();

        // Update Side Panel
        if (this.props.fontSize) this.props.fontSize.value = Math.round(textNode.fontSize());
        if (this.props.fontFamily) this.props.fontFamily.value = textNode.fontFamily();

        // Sync Styles
        const style = textNode.fontStyle() || 'normal';
        if (this.props.bold) this.props.bold.classList.toggle('active', style.includes('bold'));
        if (this.props.italic) this.props.italic.classList.toggle('active', style.includes('italic'));

        // Sync Color
        if (this.props.colorPalette) {
            const fill = textNode.fill();
            this.props.colorPalette.querySelectorAll('.color-swatch').forEach(sw => {
                if (sw.dataset.color === fill) sw.classList.add('active');
                else sw.classList.remove('active');
            });
        }

        textNode.getLayer().batchDraw();
    }

    // Edit a single text node
    editNode(textNode, stage) {
        textNode.hide();
        this.transformer.hide();

        const layer = textNode.getLayer();
        layer.batchDraw();

        // Create Textarea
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
        textarea.style.zIndex = '10000000'; // Top
        textarea.style.top = areaPosition.y + 'px';
        textarea.style.left = areaPosition.x + 'px';
        textarea.style.width = textNode.width() - textNode.padding() * 2 + 'px';
        textarea.style.height = textNode.height() - textNode.padding() * 2 + 5 + 'px';
        textarea.style.fontSize = textNode.fontSize() + 'px';
        textarea.style.border = 'none';
        textarea.style.padding = '0px';
        textarea.style.margin = '0px';
        textarea.style.overflow = 'hidden';
        textarea.style.background = 'none';
        textarea.style.outline = 'none';
        textarea.style.resize = 'none';
        textarea.style.lineHeight = textNode.lineHeight();
        textarea.style.fontFamily = textNode.fontFamily();
        textarea.style.transformOrigin = 'left top';
        textarea.style.textAlign = textNode.align();
        textarea.style.color = textNode.fill();

        // Rotation
        const rotation = textNode.rotation();
        let transform = '';
        if (rotation) {
            transform += 'rotateZ(' + rotation + 'deg)';
        }

        var isFirefox = navigator.userAgent.toLowerCase().indexOf('firefox') > -1;
        if (isFirefox) {
            transform += 'translateY(-' + (2 + Math.round(textNode.fontSize() / 20)) + 'px)';
        }
        textarea.style.transform = transform;
        textarea.style.height = 'auto'; // Auto expand height

        // Focus
        textarea.focus();

        const removeTextarea = () => {
            textarea.parentNode.removeChild(textarea);
            window.removeEventListener('click', handleOutsideClick);

            textNode.show();
            this.transformer.show();
            layer.batchDraw();
        };

        const handleOutsideClick = (e) => {
            if (e.target !== textarea) {
                textNode.text(textarea.value);
                removeTextarea();
            }
        };

        textarea.addEventListener('keydown', (e) => {
            // shift+enter for new line
            if (e.keyCode === 13 && !e.shiftKey) {
                textNode.text(textarea.value);
                removeTextarea();
            }
            if (e.keyCode === 27) { // Escape
                removeTextarea();
            }
        });

        setTimeout(() => {
            window.addEventListener('click', handleOutsideClick);
        });
    }


}

export const editPdfFeature = new EditPdfFeature();
