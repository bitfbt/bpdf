/**
 * Compress & Security Feature
 * PDF compression and digital signature verification/signing
 */

export class CompressSecurityFeature {
    constructor() {
        // Tab elements
        this.tabs = document.querySelectorAll('.cs-tab');
        this.panels = document.querySelectorAll('.cs-panel');

        // Compress elements
        this.compressUpload = document.getElementById('compressUpload');
        this.compressFileInput = document.getElementById('compressFileInput');
        this.compressFileInfo = document.getElementById('compressFileInfo');
        this.compressFilename = document.getElementById('compressFilename');
        this.compressOriginalSize = document.getElementById('compressOriginalSize');
        this.compressBtn = document.getElementById('compressBtn');
        this.compressResult = document.getElementById('compressResult');
        this.qualityOptions = document.querySelectorAll('.quality-option');

        // Security/Verify elements
        this.securityUpload = document.getElementById('securityUpload');
        this.securityFileInput = document.getElementById('securityFileInput');
        this.securityFileInfo = document.getElementById('securityFileInfo');
        this.securityFilename = document.getElementById('securityFilename');
        this.securityFileSize = document.getElementById('securityFileSize');
        this.signatureInfo = document.getElementById('signatureInfo');
        this.noSignatureInfo = document.getElementById('noSignatureInfo');

        // Signing elements
        this.signUpload = document.getElementById('signUpload');
        this.signFileInput = document.getElementById('signFileInput');
        this.signFileInfo = document.getElementById('signFileInfo');
        this.signFilename = document.getElementById('signFilename');
        this.signFileSize = document.getElementById('signFileSize');
        this.signOptions = document.getElementById('signOptions');
        this.signBtn = document.getElementById('signBtn');
        this.signResult = document.getElementById('signResult');

        // State
        this.compressFile = null;
        this.securityFile = null;
        this.signFile = null;
        this.selectedQuality = 'medium';
        this.signType = 'quick'; // 'quick' or 'cert'

        this.bindEvents();
    }

    bindEvents() {
        // Tab switching
        this.tabs.forEach(tab => {
            tab.addEventListener('click', () => this.switchTab(tab.dataset.tab));
        });

        // Compress upload
        this.compressUpload?.addEventListener('click', () => this.compressFileInput?.click());
        this.compressFileInput?.addEventListener('change', (e) => this.handleCompressFile(e));
        this.setupDragDrop(this.compressUpload, this.compressFileInput);

        // Quality selector
        this.qualityOptions.forEach(opt => {
            opt.addEventListener('click', () => {
                this.qualityOptions.forEach(o => o.classList.remove('selected'));
                opt.classList.add('selected');
                this.selectedQuality = opt.dataset.quality;
            });
        });

        // Compress button
        this.compressBtn?.addEventListener('click', () => this.compressPdf());

        // Security/Verify upload
        this.securityUpload?.addEventListener('click', () => this.securityFileInput?.click());
        this.securityFileInput?.addEventListener('change', (e) => this.handleSecurityFile(e));
        this.setupDragDrop(this.securityUpload, this.securityFileInput);

        // Sign mode toggle (Verify / Sign)
        document.querySelectorAll('.sign-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => this.switchSignMode(btn.dataset.mode));
        });

        // Sign type toggle (Quick / Cert)
        document.querySelectorAll('.sign-type-btn').forEach(btn => {
            btn.addEventListener('click', () => this.switchSignType(btn.dataset.type));
        });

        // Sign upload
        this.signUpload?.addEventListener('click', () => this.signFileInput?.click());
        this.signFileInput?.addEventListener('change', (e) => this.handleSignFile(e));
        this.setupDragDrop(this.signUpload, this.signFileInput);

        // Sign button
        this.signBtn?.addEventListener('click', () => this.signPdf());
    }

    switchSignMode(mode) {
        document.querySelectorAll('.sign-mode-btn').forEach(btn => {
            const isActive = btn.dataset.mode === mode;
            btn.style.borderColor = isActive ? '#0096fd' : '#e0e0e0';
            btn.style.background = isActive ? '#e8f4fd' : 'white';
            btn.style.color = isActive ? '#0096fd' : '#666';
        });

        document.getElementById('verifyMode')?.classList.toggle('hidden', mode !== 'verify');
        document.getElementById('signMode')?.classList.toggle('hidden', mode !== 'sign');
    }

    switchSignType(type) {
        this.signType = type;
        document.querySelectorAll('.sign-type-btn').forEach(btn => {
            const isActive = btn.dataset.type === type;
            btn.style.borderColor = isActive ? '#00cc66' : '#e0e0e0';
            btn.style.background = isActive ? '#e8fdf0' : 'white';
        });

        document.getElementById('quickSignForm')?.classList.toggle('hidden', type !== 'quick');
        document.getElementById('certSignForm')?.classList.toggle('hidden', type !== 'cert');
    }

    handleSignFile(e) {
        const file = e.target.files?.[0];
        if (!file || file.type !== 'application/pdf') {
            alert('Please select a PDF file');
            return;
        }

        this.signFile = file;
        if (this.signFilename) this.signFilename.textContent = file.name;
        if (this.signFileSize) this.signFileSize.textContent = this.formatSize(file.size);
        this.signFileInfo?.classList.remove('hidden');
        this.signOptions?.classList.remove('hidden');
        this.signResult?.classList.add('hidden');
    }

    async signPdf() {
        if (!this.signFile) {
            alert('Please upload a PDF first');
            return;
        }

        this.signBtn.disabled = true;
        this.signBtn.textContent = 'Signing...';

        try {
            const formData = new FormData();
            formData.append('file', this.signFile);

            let endpoint;
            if (this.signType === 'quick') {
                const name = document.getElementById('signerNameInput')?.value;
                const email = document.getElementById('signerEmailInput')?.value;
                const reason = document.getElementById('signReasonInput')?.value;

                if (!name || !email) {
                    alert('Please enter your name and email');
                    return;
                }

                formData.append('name', name);
                formData.append('email', email);
                if (reason) formData.append('reason', reason);
                endpoint = '/api/signature/quick-sign';
            } else {
                const certFile = document.getElementById('certFileInput')?.files?.[0];
                const password = document.getElementById('certPasswordInput')?.value;
                const reason = document.getElementById('certReasonInput')?.value;

                if (!certFile || !password) {
                    alert('Please upload certificate and enter password');
                    return;
                }

                // Read certificate as base64
                const certBase64 = await this.fileToBase64(certFile);
                formData.append('certBase64', certBase64);
                formData.append('certPassword', password);
                if (reason) formData.append('reason', reason);
                endpoint = '/api/signature/sign-with-cert';
            }

            const response = await fetch(endpoint, {
                method: 'POST',
                body: formData
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.message || 'Signing failed');
            }

            const blob = await response.blob();

            // Download signed PDF
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `signed_${this.signFile.name}`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            // Show success
            this.signResult?.classList.remove('hidden');
            console.log('PDF signed successfully');

        } catch (error) {
            console.error('Signing error:', error);
            alert('Failed to sign: ' + error.message);
        } finally {
            this.signBtn.disabled = false;
            this.signBtn.textContent = 'Sign PDF';
        }
    }

    fileToBase64(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                const base64 = reader.result.split(',')[1];
                resolve(base64);
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }


    setupDragDrop(zone, input) {
        if (!zone) return;

        zone.addEventListener('dragover', (e) => {
            e.preventDefault();
            zone.classList.add('dragover');
        });

        zone.addEventListener('dragleave', () => {
            zone.classList.remove('dragover');
        });

        zone.addEventListener('drop', (e) => {
            e.preventDefault();
            zone.classList.remove('dragover');
            const files = e.dataTransfer.files;
            if (files.length > 0 && files[0].type === 'application/pdf') {
                // Trigger the appropriate handler
                if (input === this.compressFileInput) {
                    this.handleCompressFile({ target: { files } });
                } else {
                    this.handleSecurityFile({ target: { files } });
                }
            }
        });
    }

    switchTab(tabName) {
        this.tabs.forEach(tab => {
            tab.classList.toggle('active', tab.dataset.tab === tabName);
        });

        this.panels.forEach(panel => {
            panel.classList.toggle('active', panel.id === `${tabName}Panel`);
        });
    }

    handleCompressFile(e) {
        const file = e.target.files?.[0];
        if (!file || file.type !== 'application/pdf') {
            alert('Please select a PDF file');
            return;
        }

        this.compressFile = file;
        this.compressFilename.textContent = file.name;
        this.compressOriginalSize.textContent = this.formatSize(file.size);
        this.compressFileInfo?.classList.remove('hidden');
        this.compressBtn.disabled = false;
        this.compressResult?.classList.add('hidden');
    }

    handleSecurityFile(e) {
        const file = e.target.files?.[0];
        if (!file || file.type !== 'application/pdf') {
            alert('Please select a PDF file');
            return;
        }

        this.securityFile = file;
        this.securityFilename.textContent = file.name;
        this.securityFileSize.textContent = this.formatSize(file.size);
        this.securityFileInfo?.classList.remove('hidden');

        // Check for signatures
        this.checkSignatures(file);
    }

    async checkSignatures(file) {
        try {
            const arrayBuffer = await file.arrayBuffer();
            const pdfBytes = new Uint8Array(arrayBuffer);

            // Look for signature dictionary in PDF
            // PDFs with signatures contain /Sig or /SigFlags entries
            const pdfString = new TextDecoder('latin1').decode(pdfBytes);

            const hasSignature = pdfString.includes('/Sig') ||
                pdfString.includes('/SigFlags') ||
                pdfString.includes('/ByteRange');

            if (hasSignature) {
                // Try to extract signature info
                const sigInfo = this.extractSignatureInfo(pdfString);
                this.displaySignatureInfo(sigInfo);
            } else {
                this.displayNoSignature();
            }
        } catch (error) {
            console.error('Error checking signatures:', error);
            this.displayNoSignature();
        }
    }

    extractSignatureInfo(pdfString) {
        // Basic extraction of signature metadata
        // This is a simplified approach - full validation would require crypto libraries

        const info = {
            signer: 'Unknown',
            date: 'Unknown',
            reason: 'Not specified',
            status: 'Signature detected (validation requires certificate verification)'
        };

        // Try to find common signature fields
        const nameMatch = pdfString.match(/\/Name\s*\(([^)]+)\)/);
        if (nameMatch) {
            info.signer = nameMatch[1];
        }

        const reasonMatch = pdfString.match(/\/Reason\s*\(([^)]+)\)/);
        if (reasonMatch) {
            info.reason = reasonMatch[1];
        }

        const dateMatch = pdfString.match(/\/M\s*\(D:(\d{4})(\d{2})(\d{2})/);
        if (dateMatch) {
            const year = dateMatch[1];
            const month = parseInt(dateMatch[2]);
            const day = dateMatch[3];
            const months = ['January', 'February', 'March', 'April', 'May', 'June',
                'July', 'August', 'September', 'October', 'November', 'December'];
            info.date = `${months[month - 1]} ${parseInt(day)}, ${year}`;
        }

        return info;
    }

    displaySignatureInfo(info) {
        this.signatureInfo?.classList.remove('hidden');
        this.noSignatureInfo?.classList.add('hidden');

        const status = document.getElementById('signatureStatus');
        if (status) {
            status.className = 'signature-status signed';
            status.innerHTML = `
                <span class="icon">✅</span>
                <span class="text">Document is digitally signed</span>
            `;
        }

        document.getElementById('signerName').textContent = info.signer;
        document.getElementById('signDate').textContent = info.date;
        document.getElementById('signReason').textContent = info.reason;
        document.getElementById('signStatus').textContent = info.status;
    }

    displayNoSignature() {
        this.signatureInfo?.classList.add('hidden');
        this.noSignatureInfo?.classList.remove('hidden');
    }

    async compressPdf() {
        if (!this.compressFile) return;

        this.compressBtn.disabled = true;
        this.compressBtn.textContent = 'Compressing...';

        try {
            const originalSize = this.compressFile.size;

            // Quality settings (JPEG quality for canvas export)
            const qualitySettings = {
                'low': 0.3,      // Maximum compression, lower quality
                'medium': 0.5,  // Balanced
                'high': 0.7     // Better quality, less compression
            };
            const jpegQuality = qualitySettings[this.selectedQuality] || 0.5;

            // Scale factors (reduce resolution for more compression)
            const scaleSettings = {
                'low': 0.7,
                'medium': 0.85,
                'high': 1.0
            };
            const scaleFactor = scaleSettings[this.selectedQuality] || 0.85;

            // Load the PDF with PDF.js
            const arrayBuffer = await this.compressFile.arrayBuffer();
            const pdfDoc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
            const numPages = pdfDoc.numPages;

            // Create new PDF with pdf-lib
            const { PDFDocument } = PDFLib;
            const newPdfDoc = await PDFDocument.create();

            this.compressBtn.textContent = `Compressing... (0/${numPages})`;

            for (let i = 1; i <= numPages; i++) {
                this.compressBtn.textContent = `Compressing... (${i}/${numPages})`;

                const page = await pdfDoc.getPage(i);
                const viewport = page.getViewport({ scale: scaleFactor });

                // Create canvas
                const canvas = document.createElement('canvas');
                canvas.width = viewport.width;
                canvas.height = viewport.height;
                const ctx = canvas.getContext('2d');

                // Render page to canvas
                await page.render({
                    canvasContext: ctx,
                    viewport: viewport
                }).promise;

                // Convert to JPEG (lossy compression)
                const jpegDataUrl = canvas.toDataURL('image/jpeg', jpegQuality);

                // Embed image in new PDF
                const jpegImage = await newPdfDoc.embedJpg(jpegDataUrl);

                // Add page with same aspect ratio
                const newPage = newPdfDoc.addPage([jpegImage.width, jpegImage.height]);
                newPage.drawImage(jpegImage, {
                    x: 0,
                    y: 0,
                    width: jpegImage.width,
                    height: jpegImage.height
                });
            }

            // Save compressed PDF
            const compressedBytes = await newPdfDoc.save();
            const compressedSize = compressedBytes.length;

            // Show results
            this.showCompressionResult(originalSize, compressedSize);

            // Download
            const blob = new Blob([compressedBytes], { type: 'application/pdf' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `compressed_${this.compressFile.name}`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            console.log(`Compression complete: ${this.formatSize(originalSize)} → ${this.formatSize(compressedSize)}`);

        } catch (error) {
            console.error('Compression error:', error);
            alert('Failed to compress: ' + error.message);
        } finally {
            this.compressBtn.disabled = false;
            this.compressBtn.textContent = 'Compress PDF';
        }
    }


    showCompressionResult(original, compressed) {
        this.compressResult?.classList.remove('hidden');
        this.compressResult?.classList.remove('error');

        document.getElementById('resultOriginalSize').textContent = this.formatSize(original);
        document.getElementById('resultCompressedSize').textContent = this.formatSize(compressed);

        const savedPercent = Math.round((1 - compressed / original) * 100);
        const badge = document.getElementById('savingsBadge');
        if (badge) {
            if (savedPercent > 0) {
                badge.textContent = `${savedPercent}% smaller`;
                badge.style.background = '#00cc66';
            } else {
                badge.textContent = 'No size reduction';
                badge.style.background = '#888';
            }
        }
    }

    formatSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    }
}
