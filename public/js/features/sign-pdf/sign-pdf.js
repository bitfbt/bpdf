import { eventBus } from '../../core/events.js';

export class SignPdfFeature {
    constructor() {
        this.isActive = false;
        this.feSignBtn = Array.from(document.querySelectorAll('.tool-btn')).find(btn => btn.innerText.includes('Sign'));
        this.mainCanvas = document.getElementById('feMainCanvas');

        // In a real app, we'd inject a modal or a floating pad. 
        // For this POC, let's use a simple interaction: Click to place a signature (placeholder image for now)
        // or open a signature modal.

        this.bindEvents();
    }

    bindEvents() {
        if (this.feSignBtn) {
            this.feSignBtn.addEventListener('click', () => {
                this.toggle(!this.isActive);
                // Also trigger 'feature-selected' to deactivate others
                if (this.isActive) eventBus.emit('feature-selected', 'sign-pdf');
            });
        }

        eventBus.on('feature-selected', (feature) => {
            if (feature !== 'sign-pdf') {
                this.toggle(false);
            }
        });

        // Listen for page clicks to place signature if active
        eventBus.on('page-rendered', (data) => {
            this.attachPageListener(data.pageContainer, data.pageNum, data.viewport, data.scale);
        });
    }

    toggle(active) {
        this.isActive = active;
        if (this.isActive) {
            if (this.feSignBtn) this.feSignBtn.classList.add('active');
            this.mainCanvas.style.cursor = 'copy'; // Different cursor for sign
        } else {
            if (this.feSignBtn) this.feSignBtn.classList.remove('active');
            this.mainCanvas.style.cursor = 'default';
        }
    }

    attachPageListener(container, pageNum, viewport, scale) {
        container.addEventListener('click', (e) => {
            if (!this.isActive) return;
            // Prevent conflict if clicking on existing elements
            if (e.target.closest('.signature-annotation')) return;

            const rect = container.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;

            this.createSignaturePlaceholder(x, y, container);

            // In a real implementation:
            // 1. Open Modal -> User draws/uploads -> Returns image data
            // 2. Place image at (x,y)
            // 3. Add to annotations list as type 'image'

            this.toggle(false);
        });
    }

    createSignaturePlaceholder(x, y, container) {
        const sig = document.createElement('div');
        sig.className = 'signature-annotation';
        sig.textContent = 'Signed';
        sig.style.position = 'absolute';
        sig.style.left = `${x}px`;
        sig.style.top = `${y}px`;
        sig.style.fontFamily = 'Cursive';
        sig.style.fontSize = '24px';
        sig.style.color = 'darkblue';
        sig.style.pointerEvents = 'none'; // simple for now

        container.appendChild(sig);
    }
}

export const signPdfFeature = new SignPdfFeature();
