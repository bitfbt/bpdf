import { eventBus } from '../../core/events.js';

export class ImagePdfFeature {
    constructor() {
        this.isActive = false;
        this.feImageBtn = document.getElementById('feImageBtn');

        // Page data
        this.pageData = {}; // { pageNum: { stage, layer, scale } }
        this.selectedNode = null;

        // Hidden file input for image selection
        this.fileInput = document.createElement('input');
        this.fileInput.type = 'file';
        this.fileInput.accept = 'image/*';
        this.fileInput.style.display = 'none';
        document.body.appendChild(this.fileInput);

        // Pending image data
        this.pendingImageData = null;

        this.bindEvents();
    }

    bindEvents() {
        if (this.feImageBtn) {
            this.feImageBtn.addEventListener('click', () => {
                console.log('Image button clicked');
                this.toggle(!this.isActive);
            });
        }

        eventBus.on('feature-selected', (feature) => {
            if (feature !== 'image-pdf' && this.isActive) {
                this.disable();
            }
        });

        eventBus.on('file-loaded', () => {
            this.isActive = false;
            this.pageData = {};
            this.updateButtonState();
        });

        eventBus.on('page-rendered', (data) => {
            this.attachToPage(data);
        });

        // File input change
        this.fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                this.loadImage(file);
            }
        });

        // Keyboard delete
        document.addEventListener('keydown', (e) => {
            if (!this.isActive) return;
            if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedNode) {
                e.preventDefault();
                this.selectedNode.destroy();
                this.selectedNode = null;
                this.redrawAll();
            }
        });
    }

    attachToPage({ pageContainer, pageNum, viewport, scale }) {
        const fullEditor = document.getElementById('fullEditorSection');
        if (!fullEditor || !fullEditor.contains(pageContainer)) return;
        if (this.pageData[pageNum]) return;

        const stageDiv = document.createElement('div');
        stageDiv.className = 'image-stage';
        stageDiv.style.cssText = `
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            z-index: 85;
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
        eventBus.emit('feature-selected', 'image-pdf');
        this.setPointerEvents(true);

        // Reset file input to allow selecting same file again
        this.fileInput.value = '';

        // Open file picker
        this.fileInput.click();

        console.log('Image: Feature enabled, file picker opened');
    }

    disable() {
        this.isActive = false;
        this.updateButtonState();
        this.setPointerEvents(false);
        this.selectedNode = null;
        this.pendingImageData = null;
    }

    updateButtonState() {
        if (this.feImageBtn) {
            this.feImageBtn.classList.toggle('active', this.isActive);
        }
    }

    setPointerEvents(enable) {
        Object.values(this.pageData).forEach(pd => {
            if (pd.stage) {
                pd.stage.container().style.pointerEvents = enable ? 'auto' : 'none';
            }
        });
    }

    loadImage(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            this.pendingImageData = e.target.result;
            this.placeImageAutomatically();
        };
        reader.readAsDataURL(file);
    }

    placeImageAutomatically() {
        if (!this.pendingImageData) return;

        // If no pages attached yet, attach to existing pages
        if (Object.keys(this.pageData).length === 0) {
            this.attachToExistingPages();
        }

        // Place on first page at center
        const pageNums = Object.keys(this.pageData).sort((a, b) => a - b);
        if (pageNums.length > 0) {
            const firstPageNum = parseInt(pageNums[0]);
            const pageData = this.pageData[firstPageNum];
            const centerX = pageData.stage.width() / 2;
            const centerY = pageData.stage.height() / 3; // Upper third for better visibility
            this.placeImage(firstPageNum, centerX, centerY);
            console.log('Image: Auto-placed at center of page', firstPageNum);
        } else {
            console.warn('Image: No pages available to place image');
        }
    }

    attachToExistingPages() {
        const fullEditor = document.getElementById('fullEditorSection');
        const pageContainers = fullEditor?.querySelectorAll('.pdf-page-container') || [];

        pageContainers.forEach((pageContainer, index) => {
            const pageNum = index + 1;
            if (this.pageData[pageNum]) return;

            const canvas = pageContainer.querySelector('canvas');
            if (!canvas) return;

            const stageDiv = document.createElement('div');
            stageDiv.className = 'image-stage';
            stageDiv.style.cssText = `
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                z-index: 85;
                pointer-events: auto;
            `;
            pageContainer.appendChild(stageDiv);

            const stage = new Konva.Stage({
                container: stageDiv,
                width: canvas.width,
                height: canvas.height
            });

            const layer = new Konva.Layer();
            stage.add(layer);

            this.pageData[pageNum] = { stage, layer, scale: 1, pageContainer };
            console.log('Image: Attached to existing page', pageNum);
        });
    }

    placeImage(pageNum, x, y) {
        const pageData = this.pageData[pageNum];
        if (!pageData || !this.pendingImageData) return;

        const layer = pageData.layer;

        // Create Konva image
        const imageObj = new Image();
        imageObj.onload = () => {
            // Scale image to reasonable size (max 300px width)
            let width = imageObj.width;
            let height = imageObj.height;
            const maxWidth = 300;
            if (width > maxWidth) {
                const ratio = maxWidth / width;
                width = maxWidth;
                height = height * ratio;
            }

            const konvaImage = new Konva.Image({
                x: x - width / 2,
                y: y - height / 2,
                image: imageObj,
                width: width,
                height: height,
                draggable: true,
                name: 'placed-image'
            });

            // Store data URL for saving
            konvaImage.setAttr('dataUrl', this.pendingImageData);

            layer.add(konvaImage);

            // Transformer for resize
            const transformer = new Konva.Transformer({
                nodes: [konvaImage],
                keepRatio: true,
                enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right']
            });
            layer.add(transformer);

            // Click to select
            konvaImage.on('click tap', (e) => {
                e.cancelBubble = true;
                this.deselectAll();
                this.selectedNode = konvaImage;
                transformer.nodes([konvaImage]);
                layer.batchDraw();
            });

            // Stage click to deselect
            pageData.stage.on('click tap', (e) => {
                if (e.target === pageData.stage) {
                    this.deselectAll();
                }
            });

            layer.batchDraw();
            this.pendingImageData = null;
            console.log('Image: Placed image at', x, y);
        };
        imageObj.src = this.pendingImageData;
    }

    deselectAll() {
        this.selectedNode = null;
        Object.values(this.pageData).forEach(pd => {
            pd.layer.find('Transformer').forEach(tr => tr.nodes([]));
            pd.layer.batchDraw();
        });
    }

    redrawAll() {
        Object.values(this.pageData).forEach(pd => pd.layer.batchDraw());
    }

    getAnnotations() {
        const annotations = [];

        Object.entries(this.pageData).forEach(([pageNum, data]) => {
            data.layer.find('.placed-image').forEach(node => {
                annotations.push({
                    type: 'image',
                    pageNum: parseInt(pageNum),
                    dataUrl: node.getAttr('dataUrl'),
                    x: node.x(),
                    y: node.y(),
                    width: node.width() * node.scaleX(),
                    height: node.height() * node.scaleY(),
                    scale: data.scale || 1
                });
            });
        });

        console.log('Image: getAnnotations returning', annotations.length, 'annotations');
        return annotations;
    }
}

export const imagePdfFeature = new ImagePdfFeature();
