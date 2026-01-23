import { eventBus } from './events.js';
import { subscriptionService } from './subscription-service.js';

export class DocumentManager {
    constructor() {
        this.currentPDFBytes = null;
        this.originalPDFBytes = null; // Store pristine copy
        this.fileName = 'document.pdf';
        this.serverFilename = null;
    }

    async loadFile(file) {
        if (file && file.type === 'application/pdf') {
            this.fileName = file.name;
            const reader = new FileReader();
            reader.onload = async (ev) => {
                this.originalPDFBytes = new Uint8Array(ev.target.result);
                // Current working copy logic
                this.currentPDFBytes = this.originalPDFBytes.slice();

                // Emit copy for viewer
                eventBus.emit('file-loaded', this.currentPDFBytes.slice());

                // Background Upload to Server (for Secure Generation)
                this.uploadToServer(file);
            };
            reader.readAsArrayBuffer(file);
        } else {
            alert('Please select a valid PDF file.');
        }
    }

    async uploadToServer(file) {
        try {
            const formData = new FormData();
            formData.append('pdfFile', file);

            const response = await fetch('/upload', {
                method: 'POST',
                body: formData
            });

            if (response.ok) {
                const data = await response.json();
                this.serverFilename = data.filename;
                console.log('DocumentManager: File uploaded to server', this.serverFilename);
                eventBus.emit('file-uploaded', { filename: this.serverFilename });
            } else {
                console.error('DocumentManager: Upload failed');
            }
        } catch (e) {
            console.error('DocumentManager: Upload error', e);
        }
    }

    async revertToOriginal() {
        if (!this.originalPDFBytes) return;

        // Reset current bytes to original
        this.currentPDFBytes = this.originalPDFBytes.slice();

        // Reload viewer with original
        eventBus.emit('file-loaded', this.currentPDFBytes.slice());
        console.log('Document reverted to original state.');
    }

    async savePDF(annotations) {
        // Secure Server-Side Gate
        // 1. Check Auth
        const { authService } = await import('./auth-service.js');

        if (!authService.isAuthenticated) {
            if (confirm('You must be logged in to download. Login now?')) {
                await authService.loginPopup();
                if (!authService.isAuthenticated) {
                    console.log('DocumentManager: Login cancelled or failed');
                    return;
                }
            } else {
                return;
            }
        }

        // 2. Check Server File
        if (!this.serverFilename) {
            alert('Error: File not found on server. Please re-upload.');
            return;
        }

        // 3. Check Subscription
        const { subscriptionService } = await import('./subscription-service.js');
        const hasAccess = await subscriptionService.hasAccess();

        if (!hasAccess) {
            console.log('DocumentManager: No active subscription, showing plan modal');
            const selected = await subscriptionService.showPlanModal();
            if (!selected) {
                console.log('DocumentManager: Plan selection cancelled');
                return;
            }
        }

        try {
            console.log('DocumentManager: requesting secure generation...');

            // 3. Request Generation
            const token = await authService.getToken();
            const response = await fetch('/api/pdf/generate', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    filename: this.serverFilename,
                    annotations: annotations
                })
            });

            if (response.ok) {
                // 4. Download Result
                const blob = await response.blob();
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `edited_${this.fileName}`;
                document.body.appendChild(a); // Req for firefox
                a.click();
                a.remove();
                window.URL.revokeObjectURL(url);
                console.log('DocumentManager: Secure download complete');
            } else {
                const err = await response.json();
                console.error('Server generation failed:', err);
                alert(`Generation failed: ${err.message || 'Unknown error'}`);
            }

        } catch (error) {
            console.error('Error saving PDF:', error);
            alert('Failed to connect to server.');
        }
    }

    download(data) {
        const blob = new Blob([data], { type: 'application/pdf' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `edited_${this.fileName}`;
        link.click();
    }
}

export const documentManager = new DocumentManager();
