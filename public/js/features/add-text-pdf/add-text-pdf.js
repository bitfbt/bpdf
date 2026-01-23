import { eventBus } from '../../core/events.js';

export class AddTextPdfFeature {
    constructor() {
        this.isActive = false;
        this.feAddTextBtn = document.getElementById('feAddTextBtn');
        this.mainCanvas = document.getElementById('feMainCanvas');

        // Independent page data storage
        this.pageData = {}; // { pageNum: { stage, layer, scale } }
        this.addedTexts = []; // Store added texts for saving
        this.selectedNode = null; // Currently selected text node
        this.isPlacingText = false; // Flag to prevent multiple textareas

        // Default text settings
        this.defaultFontSize = 16;
        this.defaultFontFamily = 'Helvetica';
        this.defaultColor = '#000000';

        // Sidebar and property controls
        this.sidebar = document.getElementById('fePropertySidebar');
        this.props = {
            fontFamily: document.getElementById('propFontFamily'),
            fontSize: document.getElementById('propFontSize'),
            bold: document.getElementById('propBold'),
            italic: document.getElementById('propItalic'),
            colorPalette: document.getElementById('propColorPalette'),
            deleteBtn: document.getElementById('propDelete')
        };

        this.bindEvents();
        this.bindPropertyEvents();
    }

    bindEvents() {
        if (this.feAddTextBtn) {
            this.feAddTextBtn.addEventListener('click', () => {
                console.log('Add Text button clicked');
                this.toggle(!this.isActive);
            });
        }

        eventBus.on('feature-selected', (feature) => {
            if (feature !== 'add-text-pdf' && this.isActive) {
                this.disable();
            }
        });

        eventBus.on('file-loaded', () => {
            this.isActive = false;
            this.pageData = {};
            this.addedTexts = [];
            this.updateButtonState();
        });

        // Attach to pages when they're rendered
        eventBus.on('page-rendered', (data) => {
            this.attachToPage(data);
        });
    }

    bindPropertyEvents() {
        // Font Family
        if (this.props.fontFamily) {
            this.props.fontFamily.addEventListener('change', (e) => {
                if (this.selectedNode) {
                    this.selectedNode.fontFamily(e.target.value);
                    this.updateSelectedPatch();
                }
            });
        }

        // Font Size
        if (this.props.fontSize) {
            this.props.fontSize.addEventListener('change', (e) => {
                if (this.selectedNode) {
                    this.selectedNode.fontSize(parseInt(e.target.value));
                    this.updateSelectedPatch();
                }
            });
        }

        // Bold
        if (this.props.bold) {
            this.props.bold.addEventListener('click', () => {
                if (this.selectedNode) {
                    const style = this.selectedNode.fontStyle() || '';
                    const isBold = style.includes('bold');
                    const newStyle = isBold ? style.replace('bold', '').trim() : (style + ' bold').trim();
                    this.selectedNode.fontStyle(newStyle || 'normal');
                    this.props.bold.classList.toggle('active', !isBold);
                    this.updateSelectedPatch();
                }
            });
        }

        // Italic
        if (this.props.italic) {
            this.props.italic.addEventListener('click', () => {
                if (this.selectedNode) {
                    const style = this.selectedNode.fontStyle() || '';
                    const isItalic = style.includes('italic');
                    const newStyle = isItalic ? style.replace('italic', '').trim() : (style + ' italic').trim();
                    this.selectedNode.fontStyle(newStyle || 'normal');
                    this.props.italic.classList.toggle('active', !isItalic);
                    this.updateSelectedPatch();
                }
            });
        }

        // Color Palette
        if (this.props.colorPalette) {
            this.props.colorPalette.querySelectorAll('.color-swatch').forEach(swatch => {
                swatch.addEventListener('click', (e) => {
                    if (this.selectedNode) {
                        const color = e.target.dataset.color;
                        this.selectedNode.fill(color);
                        this.props.colorPalette.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
                        e.target.classList.add('active');
                        this.updateSelectedPatch();
                    }
                });
            });
        }

        // Delete
        if (this.props.deleteBtn) {
            this.props.deleteBtn.addEventListener('click', () => {
                if (this.selectedNode) {
                    const patch = this.selectedNode.getAttr('patchRef');
                    if (patch) patch.destroy();
                    this.selectedNode.destroy();
                    this.selectedNode = null;
                    Object.values(this.pageData).forEach(pd => pd.layer?.batchDraw());
                }
            });
        }
    }

    updateSelectedPatch() {
        if (!this.selectedNode) return;
        const patch = this.selectedNode.getAttr('patchRef');
        if (patch) {
            patch.x(this.selectedNode.x() - 2);
            patch.y(this.selectedNode.y() - 2);
            patch.width(this.selectedNode.width() * this.selectedNode.scaleX() + 4);
            patch.height(this.selectedNode.height() * this.selectedNode.scaleY() + 4);
        }
        Object.values(this.pageData).forEach(pd => pd.layer?.batchDraw());
    }

    showSidebar() {
        if (this.sidebar) {
            // Only use 'hidden' class for consistency with Edit Text
            this.sidebar.classList.remove('hidden');
            const textStyleGroup = document.getElementById('propTextStyleGroup');
            const thicknessGroup = document.getElementById('propThicknessGroup');
            if (textStyleGroup) textStyleGroup.style.display = 'block';
            if (thicknessGroup) thicknessGroup.style.display = 'none';
        }
    }

    hideSidebar() {
        if (this.sidebar) {
            this.sidebar.classList.add('hidden');
        }
    }

    updateSidebarFromNode(node) {
        if (!node) return;
        if (this.props.fontFamily) this.props.fontFamily.value = node.fontFamily();
        if (this.props.fontSize) this.props.fontSize.value = node.fontSize();
        const style = node.fontStyle() || '';
        if (this.props.bold) this.props.bold.classList.toggle('active', style.includes('bold'));
        if (this.props.italic) this.props.italic.classList.toggle('active', style.includes('italic'));
        if (this.props.colorPalette) {
            this.props.colorPalette.querySelectorAll('.color-swatch').forEach(s => {
                s.classList.toggle('active', s.dataset.color === node.fill());
            });
        }
    }

    attachToPage({ pageContainer, pageNum, viewport, scale }) {
        const fullEditor = document.getElementById('fullEditorSection');
        if (!fullEditor || !fullEditor.contains(pageContainer)) return;
        if (this.pageData[pageNum]) return;

        const stageDiv = document.createElement('div');
        stageDiv.className = 'add-text-stage';
        stageDiv.style.cssText = `
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            z-index: 100;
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

        // Shared Transformer for this page
        const transformer = new Konva.Transformer({
            nodes: [],
            enabledAnchors: ['middle-left', 'middle-right'],
            boundBoxFunc: (oldBox, newBox) => {
                newBox.width = Math.max(30, newBox.width);
                return newBox;
            }
        });
        layer.add(transformer);

        this.pageData[pageNum] = { stage, layer, transformer, scale, pageContainer };

        // Bind interactive events
        this.bindStageEvents(stage, pageContainer, pageNum);
    }

    bindStageEvents(stage, pageContainer, pageNum) {
        stage.on('click tap', (e) => {
            // Only proceed if active
            if (!this.isActive) return;

            // If clicking on the stage background (not on a shape/text)
            if (e.target === stage) {
                // If we have a selection, deselect it
                if (this.selectedNode) {
                    // Start by checking if the selected node is on THIS page
                    // If so, we use this page's transformer. 
                    // If not, we need to find the transformer for the selected node.
                    // Actually, we can just use this.selectedNode to find its layer/transformer.

                    const nodeLayer = this.selectedNode.getLayer();
                    if (nodeLayer) {
                        const transformer = nodeLayer.findOne('Transformer');
                        if (transformer) transformer.nodes([]);
                    }
                    this.selectedNode = null;

                    // Force redraw of the layer that had the selection
                    if (nodeLayer) nodeLayer.batchDraw();
                }

                // Add Text logic
                // Ensure we aren't already placing text
                if (!this.isPlacingText) {
                    // Get pointer position
                    const pointer = stage.getPointerPosition();
                    // If pointer is missing (rare), fallback
                    const x = pointer ? pointer.x : 0;
                    const y = pointer ? pointer.y : 0;

                    console.log('Add Text: Single-click placing textarea at page', pageNum, 'position', x, y);
                    this.placeTextarea(pageContainer, pageNum, x, y);
                }
            }
        });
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
        this.isPlacingText = false;
        this.updateButtonState();
        eventBus.emit('feature-selected', 'add-text-pdf');
        this.setupAllPagesInteraction();
        this.showSidebar();
        this.setPlusCursor(true);
        // Enable pointer events on stages with added text
        this.setStagePointerEvents(true);
    }

    disable() {
        this.isActive = false;
        this.isPlacingText = false;
        this.updateButtonState();
        this.removeAllPagesInteraction();
        this.hideSidebar();
        this.selectedNode = null;
        this.setPlusCursor(false);
        // IMPORTANT: Disable pointer events so Edit Text can work
        this.setStagePointerEvents(false);
    }

    // Control pointer-events on all Add Text stages
    setStagePointerEvents(enable) {
        Object.values(this.pageData).forEach(pd => {
            if (pd.stage) {
                pd.stage.container().style.pointerEvents = enable ? 'auto' : 'none';
            }
        });
    }

    updateButtonState() {
        if (this.feAddTextBtn) {
            this.feAddTextBtn.classList.toggle('active', this.isActive);
        }
    }

    setPlusCursor(enable) {
        const fullEditor = document.getElementById('fullEditorSection');
        const pageContainers = fullEditor?.querySelectorAll('.pdf-page-container') || [];
        pageContainers.forEach(container => {
            container.style.cursor = enable ? 'crosshair' : 'default';
        });
    }

    setupAllPagesInteraction() {
        const fullEditor = document.getElementById('fullEditorSection');
        const pageContainers = fullEditor?.querySelectorAll('.pdf-page-container') || [];
        console.log('Add Text: Setting up for', pageContainers.length, 'pages');

        pageContainers.forEach((container, index) => {
            this.setupPageInteraction(container, index + 1);
        });
    }

    setupPageInteraction(pageContainer, pageNum) {
        // Legacy: We no longer need specific DOM listeners since we use Konva Stage click.
        // But we might keep this for cursor management or other fallback.
        // For now, we removed the dblclick handler.
        if (pageContainer._addTextDblClickHandler) {
            pageContainer.removeEventListener('dblclick', pageContainer._addTextDblClickHandler);
            pageContainer._addTextDblClickHandler = null;
        }
    }

    removeAllPagesInteraction() {
        const fullEditor = document.getElementById('fullEditorSection');
        const pageContainers = fullEditor?.querySelectorAll('.pdf-page-container') || [];
        pageContainers.forEach((container) => {
            if (container._addTextDblClickHandler) {
                container.removeEventListener('dblclick', container._addTextDblClickHandler);
                container._addTextDblClickHandler = null;
            }
        });
    }

    placeTextarea(pageContainer, pageNum, x, y) {
        this.isPlacingText = true;
        this.setPlusCursor(false);

        // Boundary Checks
        const pageWidth = pageContainer.offsetWidth;
        const pageHeight = pageContainer.offsetHeight;
        const wrapperWidth = 140; // min-width + padding safe buffer
        const wrapperHeight = 40; // min-height + padding
        const buttonHeight = 30;  // Space needed for buttons

        // 1. Horizontal Correction: Prevent going off right edge
        let finalX = x;
        if (x + wrapperWidth > pageWidth) {
            finalX = Math.max(0, pageWidth - wrapperWidth - 10); // 10px buffer
        }

        // 2. Vertical Decision: Buttons Top or Bottom?
        // Default is bottom. If too close to bottom, flip to top.
        // Also check top edge: if too close to top AND bottom, prefer bottom (or just fit in).
        let buttonsOnTop = false;
        if (y + wrapperHeight + buttonHeight > pageHeight) {
            buttonsOnTop = true;
        }

        const wrapper = document.createElement('div');
        wrapper.style.cssText = `
            position: absolute;
            left: ${finalX}px;
            top: ${y}px;
            min-width: 120px;
            min-height: 22px;
            z-index: 1000;
        `;

        const textarea = document.createElement('textarea');
        textarea.style.cssText = `
            width: 100%;
            height: 100%;
            min-width: 120px;
            min-height: 22px;
            font-size: ${this.defaultFontSize}px;
            font-family: ${this.defaultFontFamily}, sans-serif;
            color: #007bff;
            background: rgba(255, 255, 255, 0.95);
            border: 2px solid #007bff;
            padding: 2px 6px;
            outline: none;
            resize: both;
            box-sizing: border-box;
            overflow: hidden;
        `;
        textarea.placeholder = 'Insert text here';

        wrapper.appendChild(textarea);

        // Buttons positioning style
        const btnPositionStyle = buttonsOnTop
            ? `top: -28px;`
            : `bottom: -28px;`;

        // Delete button
        const deleteBtn = document.createElement('button');
        deleteBtn.innerHTML = `
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                <path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0V6z"/>
                <path fill-rule="evenodd" d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1v1zM4.118 4 4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4H4.118zM2.5 3V2h11v1h-11z"/>
            </svg>
        `;
        deleteBtn.style.cssText = `
            position: absolute;
            ${btnPositionStyle}
            right: 65px;
            background: #dc3545;
            color: white;
            border: none;
            border-radius: 4px;
            padding: 4px 8px;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            z-index: 1002;
            height: 24px;
        `;
        deleteBtn.title = 'Discard';
        wrapper.appendChild(deleteBtn);

        // Done button
        const doneBtn = document.createElement('button');
        doneBtn.textContent = '✓ Done';
        doneBtn.style.cssText = `
            position: absolute;
            ${btnPositionStyle}
            right: 0;
            background: #007bff;
            color: white;
            border: none;
            border-radius: 4px;
            padding: 4px 10px;
            font-size: 12px;
            cursor: pointer;
            z-index: 1002;
            height: 24px;
        `;
        wrapper.appendChild(doneBtn);

        pageContainer.appendChild(wrapper);
        textarea.focus();

        const commitText = () => {
            const text = textarea.value.trim();
            if (text) {
                const finalX = parseFloat(wrapper.style.left) || x;
                const finalY = parseFloat(wrapper.style.top) || y;
                this.createTextNode(pageContainer, pageNum, finalX, finalY, text, wrapper.offsetWidth, wrapper.offsetHeight);
            }
            if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
            this.isPlacingText = false;
            this.setPlusCursor(true);
        };

        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
            this.isPlacingText = false;
            this.setPlusCursor(true);
        });

        doneBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            commitText();
        });

        textarea.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
                this.isPlacingText = false;
                this.setPlusCursor(true);
            }
        });
    }

    sampleBackgroundColor(pageContainer, x, y) {
        try {
            // Find the PDF canvas within the container
            const pdfCanvas = pageContainer.querySelector('canvas:not([data-konva-id])');
            if (pdfCanvas) {
                const ctx = pdfCanvas.getContext('2d', { willReadFrequently: true });
                // Sample 5x5 area
                let r = 0, g = 0, b = 0, count = 0;
                const sampleSize = 2; // +/- 2 pixels
                const sx = Math.floor(x);
                const sy = Math.floor(y);

                const data = ctx.getImageData(Math.max(0, sx - sampleSize), Math.max(0, sy - sampleSize), sampleSize * 2 + 1, sampleSize * 2 + 1).data;

                for (let i = 0; i < data.length; i += 4) {
                    r += data[i];
                    g += data[i + 1];
                    b += data[i + 2];
                    count++;
                }

                if (count > 0) {
                    r = Math.round(r / count);
                    g = Math.round(g / count);
                    b = Math.round(b / count);
                    return `rgb(${r}, ${g}, ${b})`;
                }
            }
        } catch (e) {
            console.error('Add Text: Error sampling background:', e);
        }
        return '#ffffff'; // Default fallback
    }

    createTextNode(pageContainer, pageNum, x, y, text, width, height) {
        let pageData = this.pageData[pageNum];

        if (!pageData) {
            // Should usually exist if we clicked stage, but fallback
            const stageDiv = document.createElement('div');
            stageDiv.className = 'add-text-stage';
            stageDiv.style.cssText = `
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                z-index: 100;
                pointer-events: none;
            `;
            pageContainer.appendChild(stageDiv);

            const pdfCanvas = pageContainer.querySelector('canvas');
            const stage = new Konva.Stage({
                container: stageDiv,
                width: pdfCanvas?.width || 800,
                height: pdfCanvas?.height || 1000
            });

            const layer = new Konva.Layer();
            stage.add(layer);

            // Shared Transformer
            const transformer = new Konva.Transformer({
                nodes: [],
                enabledAnchors: ['middle-left', 'middle-right'],
                boundBoxFunc: (oldBox, newBox) => {
                    newBox.width = Math.max(30, newBox.width);
                    return newBox;
                }
            });
            layer.add(transformer);

            pageData = { stage, layer, transformer, scale: 1, pageContainer };
            this.pageData[pageNum] = pageData;

            // Bind events for this new stage
            this.bindStageEvents(stage, pageContainer, pageNum);
        }

        const layer = pageData.layer;

        // Smart Background Sampling
        // Default to white if sampling fails
        let bgColor = '#ffffff';
        try {
            // Find the PDF canvas within the container (it's usually the first canvas not belonging to Konva)
            // Konva stages create their own divs/canvases. The PDF is rendered by PDF.js into a canvas.
            const pdfCanvas = pageContainer.querySelector('canvas:not([data-konva-id])');
            if (pdfCanvas) {
                const ctx = pdfCanvas.getContext('2d', { willReadFrequently: true });
                // Sample the center point of where text will be
                // We use a small average of 5x5 pixels to avoid noise
                let r = 0, g = 0, b = 0, count = 0;
                // Sample area slightly larger than a single pixel
                const sampleSize = 2; // +/- 2 pixels
                const sx = Math.floor(x);
                const sy = Math.floor(y);

                const data = ctx.getImageData(Math.max(0, sx - sampleSize), Math.max(0, sy - sampleSize), sampleSize * 2 + 1, sampleSize * 2 + 1).data;

                for (let i = 0; i < data.length; i += 4) {
                    r += data[i];
                    g += data[i + 1];
                    b += data[i + 2];
                    count++;
                }

                if (count > 0) {
                    r = Math.round(r / count);
                    g = Math.round(g / count);
                    b = Math.round(b / count);
                    bgColor = `rgb(${r}, ${g}, ${b})`;
                    console.log('Add Text: Smart background sampled:', bgColor);
                }
            } else {
                console.warn('Add Text: Could not find PDF canvas for sampling');
            }
        } catch (e) {
            console.error('Add Text: Error sampling background:', e);
            bgColor = '#ffffff'; // Fallback
        }

        // Create text node
        const textNode = new Konva.Text({
            x: x,
            y: y,
            text: text,
            fontSize: this.defaultFontSize,
            fontFamily: this.defaultFontFamily,
            fill: this.defaultColor,
            draggable: true,
            name: 'added-text'
        });

        // Create background patch
        const patch = new Konva.Rect({
            x: x - 2,
            y: y - 2,
            width: textNode.width() + 4,
            height: textNode.height() + 4,
            fill: bgColor,
            listening: false,
            name: 'text-patch'
        });

        textNode.setAttr('patchRef', patch);
        layer.add(patch); // Patch IS added to providing hiding/blending capability
        layer.add(textNode);

        // Get shared transformer
        const transformer = pageData.transformer;

        // Update patch on transform/drag
        const updatePatch = () => {
            patch.x(textNode.x() - 2);
            patch.y(textNode.y() - 2);
            patch.width(textNode.width() * textNode.scaleX() + 4);
            patch.height(textNode.height() * textNode.scaleY() + 4);
        };
        textNode.on('transform dragmove', updatePatch);

        // Dynamic Background Update on Drag End
        textNode.on('dragend', () => {
            const newColor = this.sampleBackgroundColor(pageContainer, textNode.x(), textNode.y());
            patch.fill(newColor);
            console.log('Add Text: Background updated on move to:', newColor);
            layer.batchDraw();
        });

        // Enable pointer events on stage
        pageData.stage.container().style.pointerEvents = 'auto';

        // SINGLE-CLICK on text to select and show sidebar
        textNode.on('click tap', (e) => {
            e.cancelBubble = true;

            // If selecting a DIFFERENT node, deselect previous first
            if (this.selectedNode && this.selectedNode !== textNode) {
                const prevLayer = this.selectedNode.getLayer();
                if (prevLayer) {
                    const prevTrans = prevLayer.findOne('Transformer');
                    if (prevTrans) prevTrans.nodes([]);
                    prevLayer.batchDraw();
                }
            }

            transformer.nodes([textNode]);
            this.selectedNode = textNode;
            this.updateSidebarFromNode(textNode);
            layer.batchDraw();
        });

        // DOUBLE-CLICK on text to edit inline
        textNode.on('dblclick dbltap', (e) => {
            e.cancelBubble = true;
            this.editTextInline(textNode, pageData, transformer, updatePatch);
        });

        layer.visible(true);
        pageData.stage.visible(true);
        layer.batchDraw();

        // Store for saving
        this.addedTexts.push({
            pageNum,
            text,
            x,
            y,
            fontSize: this.defaultFontSize,
            fontFamily: this.defaultFontFamily,
            color: this.defaultColor,
            backgroundColor: bgColor,
            scale: pageData.scale || 1
        });

        console.log('Add Text: Created text node:', text);
    }

    editTextInline(textNode, pageData, transformer, updatePatch) {
        textNode.hide();
        transformer.hide();
        pageData.layer.batchDraw();

        const stageBox = pageData.stage.container().getBoundingClientRect();
        const textPosition = textNode.absolutePosition();

        const editArea = document.createElement('textarea');
        editArea.value = textNode.text();
        editArea.style.cssText = `
            position: fixed;
            left: ${stageBox.left + textPosition.x}px;
            top: ${stageBox.top + textPosition.y}px;
            width: ${textNode.width() * textNode.scaleX() + 20}px;
            min-height: ${textNode.height() * textNode.scaleY() + 10}px;
            font-size: ${textNode.fontSize()}px;
            font-family: ${textNode.fontFamily()};
            color: ${textNode.fill()};
            background: rgba(255,255,255,0.95);
            border: 2px solid #007bff;
            padding: 4px;
            z-index: 10000;
            resize: both;
            outline: none;
        `;

        document.body.appendChild(editArea);
        editArea.focus();
        editArea.select();

        const finishEdit = () => {
            textNode.text(editArea.value);
            updatePatch();
            textNode.show();
            transformer.show();
            pageData.layer.batchDraw();
            if (editArea.parentNode) editArea.parentNode.removeChild(editArea);
        };

        editArea.addEventListener('blur', finishEdit);

        editArea.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                textNode.show();
                transformer.show();
                pageData.layer.batchDraw();
                if (editArea.parentNode) editArea.parentNode.removeChild(editArea);
            }
        });
    }

    getAnnotations() {
        const annotations = [];

        Object.entries(this.pageData).forEach(([pageNum, data]) => {
            const layer = data.layer;
            if (!layer) return;

            layer.find('.added-text').forEach(node => {
                const patch = node.getAttr('patchRef');
                annotations.push({
                    type: 'text-replace',  // Match document-manager format
                    pageNum: parseInt(pageNum),
                    text: node.text(),     // Use 'text' not 'newText'
                    x: node.x(),
                    y: node.y(),
                    fontSize: node.fontSize(),
                    fontFamily: node.fontFamily(),
                    fontStyle: node.fontStyle() || 'normal',
                    color: node.fill(),
                    backgroundColor: patch ? patch.fill() : '#ffffff',
                    scale: data.scale || 1,
                    // Include redaction box for proper background
                    redactionBox: patch ? {
                        x: patch.x(),
                        y: patch.y(),
                        width: patch.width(),
                        height: patch.height()
                    } : null
                });
            });
        });

        console.log('Add Text: getAnnotations returning', annotations.length, 'annotations');
        return annotations;
    }
}

export const addTextPdfFeature = new AddTextPdfFeature();
