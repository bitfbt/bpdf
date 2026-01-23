import { eventBus } from './core/events.js';
import { documentManager } from './core/document-manager.js';
import { viewer } from './core/viewer.js';
import { uiManager } from './core/ui-manager.js';
import { editPdfFeature } from './features/edit-pdf/edit-pdf.js';
import { authService } from './core/auth-service.js';
import { mergePdfFeature } from './features/merge-pdf/merge-pdf.js';

// Initialization Logic
document.addEventListener('DOMContentLoaded', async () => {
    await authService.init();



    // Bind Auth Buttons
    // Use Popup for Navbar login too, to prevent losing work if user clicks it while editing
    document.getElementById('loginBtn')?.addEventListener('click', () => authService.loginPopup());
    document.getElementById('logoutBtn')?.addEventListener('click', () => authService.logout());

    // Edit PDF Hero Tile - triggers file upload then opens editor
    const editPdfHeroTile = document.getElementById('editPdfHeroTile');
    const fileInput = document.getElementById('fileInput');
    const dropZone = document.getElementById('dropZone');

    if (editPdfHeroTile && fileInput) {
        editPdfHeroTile.addEventListener('click', (e) => {
            e.preventDefault();
            fileInput.click();
        });
        editPdfHeroTile.style.cursor = 'pointer';
    }



    // Reset flag if using standard dropzone


    // Also reset if clicking the generic upload button if it existed, but we removed it.
});

// 1. File Selected -> Load Document
eventBus.on('file-selected', async (file) => {
    await documentManager.loadFile(file);
});

// 2. File Loaded -> Render Document
// 2. File Loaded -> Render Document
eventBus.on('file-loaded', async (data) => {
    // console.log('Main.js: file-loaded triggered.');
    await viewer.loadDocument(data);

    // Always direct to Full Editor -> Edit PDF
    uiManager.showFullEditor();
    eventBus.emit('feature-selected', 'edit-pdf');
});

// 3. Full Editor Shown -> Render ALL pages (original behavior)
eventBus.on('full-editor-shown', async () => {
    await viewer.renderThumbnails(uiManager.feSidebar);
    await viewer.render(uiManager.feMainCanvas, true);
    // Scroll to top after rendering
    if (uiManager.feMainCanvas) {
        uiManager.feMainCanvas.scrollTop = 0;
    }
});

// 4. Thumbnail Clicked -> Scroll to page (all pages already loaded)
eventBus.on('thumbnail-clicked', (pageNum) => {
    const target = uiManager.feMainCanvas.querySelector(`[data-page-num="${pageNum}"]`);
    if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
});

// 5. Sync thumbnails with scroll position
document.addEventListener('DOMContentLoaded', () => {
    const feMainCanvas = document.getElementById('feMainCanvas');
    const feSidebar = document.getElementById('feSidebar');

    if (feMainCanvas && feSidebar) {
        let scrollTimeout;
        feMainCanvas.addEventListener('scroll', () => {
            // Debounce scroll events
            clearTimeout(scrollTimeout);
            scrollTimeout = setTimeout(() => {
                // Find which page is most visible
                const pages = feMainCanvas.querySelectorAll('.pdf-page-container');
                const containerRect = feMainCanvas.getBoundingClientRect();
                const containerTop = containerRect.top;
                const containerHeight = containerRect.height;

                let mostVisiblePage = 1;
                let maxVisibility = 0;

                pages.forEach(page => {
                    const pageRect = page.getBoundingClientRect();
                    const pageTop = pageRect.top - containerTop;
                    const pageBottom = pageRect.bottom - containerTop;

                    // Calculate how much of the page is visible in the container
                    const visibleTop = Math.max(0, pageTop);
                    const visibleBottom = Math.min(containerHeight, pageBottom);
                    const visibleHeight = Math.max(0, visibleBottom - visibleTop);

                    if (visibleHeight > maxVisibility) {
                        maxVisibility = visibleHeight;
                        mostVisiblePage = parseInt(page.dataset.pageNum);
                    }
                });

                // Update thumbnail highlighting
                feSidebar.querySelectorAll('.thumbnail-page').forEach(t => t.classList.remove('active'));
                const activeThumb = feSidebar.querySelector(`[data-page-num="${mostVisiblePage}"]`);
                if (activeThumb) {
                    activeThumb.classList.add('active');
                    activeThumb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            }, 100);
        });
    }
});

// CSS-based Zoom (like browser zoom - preserves edits)
let cssZoomLevel = 100;
const minZoom = 50;
const maxZoom = 200;
const zoomStep = 25;

function updateCssZoom() {
    const container = document.getElementById('feMainCanvas');
    if (container) {
        container.style.transform = `scale(${cssZoomLevel / 100})`;
        container.style.transformOrigin = 'top center';
    }
    const display = document.getElementById('zoomLevel');
    if (display) display.textContent = `${cssZoomLevel}%`;
}

eventBus.on('zoom-in', () => {
    if (cssZoomLevel < maxZoom) {
        cssZoomLevel = Math.min(maxZoom, cssZoomLevel + zoomStep);
        updateCssZoom();
    }
});

eventBus.on('zoom-out', () => {
    if (cssZoomLevel > minZoom) {
        cssZoomLevel = Math.max(minZoom, cssZoomLevel - zoomStep);
        updateCssZoom();
    }
});

// 4. Save Triggered -> Collect annotations and Save
eventBus.on('save-triggered', async () => {
    // Collect annotations from all features
    let annotations = [];

    // Edit Text
    if (editPdfFeature && editPdfFeature.getAnnotations) {
        annotations = annotations.concat(editPdfFeature.getAnnotations());
    }

    // Pencil
    if (pencilPdfFeature && pencilPdfFeature.getAnnotations) {
        annotations = annotations.concat(pencilPdfFeature.getAnnotations());
    }

    // Highlight
    if (highlightPdfFeature && highlightPdfFeature.getAnnotations) {
        annotations = annotations.concat(highlightPdfFeature.getAnnotations());
    }

    // Sign (if implemented)
    if (typeof signaturePdfFeature !== 'undefined' && signaturePdfFeature.getAnnotations) {
        annotations = annotations.concat(signaturePdfFeature.getAnnotations());
    }

    // Add Text
    if (typeof addTextPdfFeature !== 'undefined' && addTextPdfFeature.getAnnotations) {
        annotations = annotations.concat(addTextPdfFeature.getAnnotations());
    }

    // Shapes
    if (typeof shapesPdfFeature !== 'undefined' && shapesPdfFeature.getAnnotations) {
        annotations = annotations.concat(shapesPdfFeature.getAnnotations());
    }

    // Images
    if (typeof imagePdfFeature !== 'undefined' && imagePdfFeature.getAnnotations) {
        annotations = annotations.concat(imagePdfFeature.getAnnotations());
    }

    // Links
    if (typeof linkPdfFeature !== 'undefined' && linkPdfFeature.getAnnotations) {
        annotations = annotations.concat(linkPdfFeature.getAnnotations());
    }

    // Eraser (white-out strokes)
    if (typeof eraserPdfFeature !== 'undefined' && eraserPdfFeature.getAnnotations) {
        annotations = annotations.concat(eraserPdfFeature.getAnnotations());
    }

    await documentManager.savePDF(annotations);
});

// 5. Revert Triggered
eventBus.on('revert-triggered', async () => {
    await documentManager.revertToOriginal();
});

console.log('Beyond PDF: Modular App Initialized');
import { signaturePdfFeature } from './features/signature-pdf/signature-pdf.js';
import { eraserPdfFeature } from './features/eraser-pdf/eraser-pdf.js';
import { pencilPdfFeature } from './features/pencil-pdf/pencil-pdf.js';
import { highlightPdfFeature } from './features/highlight-pdf/highlight-pdf.js';
import { addTextPdfFeature } from './features/add-text-pdf/add-text-pdf.js';
import { shapesPdfFeature } from './features/shapes-pdf/shapes-pdf.js';
import { imagePdfFeature } from './features/image-pdf/image-pdf.js';
import { linkPdfFeature } from './features/link-pdf/link-pdf.js';
