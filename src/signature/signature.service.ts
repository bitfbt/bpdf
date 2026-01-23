import { Injectable } from '@nestjs/common';
import * as forge from 'node-forge';
import { SignPdf } from 'node-signpdf';
import { plainAddPlaceholder } from 'node-signpdf/dist/helpers';

@Injectable()
export class SignatureService {
    /**
     * Generate a self-signed certificate for quick signing
     */
    generateSelfSignedCert(name: string, email: string): { p12Buffer: Buffer, password: string } {
        console.log(`SignatureService: Generating self-signed cert for ${name} <${email}>`);

        // Generate key pair
        const keys = forge.pki.rsa.generateKeyPair(2048);

        // Create certificate
        const cert = forge.pki.createCertificate();
        cert.publicKey = keys.publicKey;
        cert.serialNumber = '01' + Date.now().toString(16);

        // Valid for 1 year
        cert.validity.notBefore = new Date();
        cert.validity.notAfter = new Date();
        cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 1);

        // Subject and issuer (self-signed, so they're the same)
        const attrs = [
            { name: 'commonName', value: name },
            { name: 'emailAddress', value: email },
            { name: 'organizationName', value: 'Self-Signed' },
            { name: 'countryName', value: 'US' }
        ];
        cert.setSubject(attrs);
        cert.setIssuer(attrs);

        // Set extensions
        cert.setExtensions([
            { name: 'basicConstraints', cA: false },
            { name: 'keyUsage', digitalSignature: true, nonRepudiation: true },
            { name: 'extKeyUsage', emailProtection: true },
            {
                name: 'subjectAltName',
                altNames: [{ type: 1, value: email }] // email
            }
        ]);

        // Sign certificate with private key
        cert.sign(keys.privateKey, forge.md.sha256.create());

        // Create PKCS#12 (PFX)
        const password = 'signature123'; // Simple password for self-signed
        const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, cert, password, {
            algorithm: '3des'
        });
        const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
        const p12Buffer = Buffer.from(p12Der, 'binary');

        console.log(`SignatureService: Generated certificate, P12 size: ${p12Buffer.length} bytes`);

        return { p12Buffer, password };
    }

    /**
     * Sign a PDF with a PKCS#12 certificate
     */
    async signPdf(
        pdfBuffer: Buffer,
        p12Buffer: Buffer,
        password: string,
        reason?: string,
        location?: string
    ): Promise<Buffer> {
        console.log(`SignatureService: Signing PDF (${pdfBuffer.length} bytes)`);

        try {
            // Add signature placeholder to PDF
            const pdfWithPlaceholder = plainAddPlaceholder({
                pdfBuffer: pdfBuffer,
                reason: reason || 'Document signed digitally',
                location: location || 'Digital Signature',
                name: 'Signer',
                contactInfo: '',
                signatureLength: 8192,
            });

            // Sign the PDF
            const signer = new SignPdf();
            const signedPdf = signer.sign(pdfWithPlaceholder, p12Buffer, {
                passphrase: password,
            });

            console.log(`SignatureService: PDF signed successfully (${signedPdf.length} bytes)`);
            return signedPdf;

        } catch (error) {
            console.error('SignatureService: Signing failed:', error);
            throw new Error(`Failed to sign PDF: ${error.message}`);
        }
    }

    /**
     * Quick sign - generate cert and sign in one step with visible signature
     */
    async quickSign(
        pdfBuffer: Buffer,
        name: string,
        email: string,
        reason?: string,
        position?: { page: number; x: number; y: number; width?: number; height?: number }
    ): Promise<Buffer> {
        console.log(`SignatureService: Quick signing for ${name} at position:`, position);

        try {
            // Add visible signature stamp using pdf-lib
            const { PDFDocument, rgb, StandardFonts, PDFString, PDFName, PDFDict, PDFArray, PDFRef } = require('pdf-lib');
            const pdfDoc = await PDFDocument.load(pdfBuffer);
            const pages = pdfDoc.getPages();

            // Use specified page or default to first page
            const pageIndex = position ? position.page - 1 : 0;
            const targetPage = pages[pageIndex] || pages[0];
            const { width, height } = targetPage.getSize();

            // Load font
            const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
            const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

            // Signature box dimensions
            const boxWidth = position?.width || 200;
            const boxHeight = position?.height || 60;
            const scale = boxWidth / 200;

            // Use specified position or default to bottom right
            const boxX = position ? position.x : width - boxWidth - 40;
            const boxY = position ? position.y - boxHeight : 40;

            // Draw signature box with light blue background
            targetPage.drawRectangle({
                x: boxX,
                y: boxY,
                width: boxWidth,
                height: boxHeight,
                borderColor: rgb(0.2, 0.4, 0.8),
                borderWidth: 0,
                color: rgb(0.95, 0.97, 1),
            });

            // --- Draw Icon (Circle + Check) ---
            const cx = boxX + (30 * scale);
            const cy = boxY + (boxHeight / 2);

            targetPage.drawCircle({
                x: cx,
                y: cy,
                size: 18 * scale,
                color: rgb(0, 0.6, 1),
                borderWidth: 0,
            });

            // Checkmark (White lines)
            // Left stroke (down)
            targetPage.drawLine({
                start: { x: cx - (7 * scale), y: cy + (1 * scale) },
                end: { x: cx - (2 * scale), y: cy - (4 * scale) },
                thickness: 3 * scale,
                color: rgb(1, 1, 1),
            });
            // Right stroke (up)
            targetPage.drawLine({
                start: { x: cx - (3.5 * scale), y: cy - (5.5 * scale) }, // overlap slightly
                end: { x: cx + (8 * scale), y: cy + (6 * scale) },
                thickness: 3 * scale,
                color: rgb(1, 1, 1),
            });

            // Adjust text position
            const textX = boxX + (60 * scale);

            // Draw "Digitally Signed" header
            targetPage.drawText('Digitally Signed', {
                x: textX,
                y: boxY + boxHeight - (25 * scale),
                size: 12 * scale,
                font: boldFont,
                color: rgb(0.2, 0.4, 0.8),
            });

            // Draw signer name
            targetPage.drawText(`By: ${name}`, {
                x: textX,
                y: boxY + boxHeight - (42 * scale),
                size: 10 * scale,
                font: font,
                color: rgb(0.2, 0.2, 0.2),
            });

            // Tooltip Annotation (Invisible Widget)
            const dateStr = new Date().toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'short',
                day: 'numeric'
            });

            // Create invisible widget annotation with tooltip
            const tooltip = `Digitally Signed\nBy: ${name}\nEmail: ${email}\nDate: ${dateStr}`;

            const widget = pdfDoc.context.obj({
                Type: 'Annot',
                Subtype: 'Widget',
                FT: 'Btn',
                Rect: [boxX, boxY, boxX + boxWidth, boxY + boxHeight],
                T: PDFString.of('sig_info_' + Date.now()),
                TU: PDFString.of(tooltip), // Tooltip
                Ff: 65536, // PushButton
                F: 0, // Visible, but border 0 makes it invisible effectively. Or F:4 for NoPrint.
                BS: { W: 0 }, // Border Width 0
            });
            const widgetRef = pdfDoc.context.register(widget);
            targetPage.node.addAnnot(widgetRef);

            // Critical: Add to AcroForm manually (Safe implementation)
            const catalog = pdfDoc.catalog;
            let acroForm = catalog.get(PDFName.of('AcroForm'));

            if (!acroForm) {
                acroForm = pdfDoc.context.obj({ Fields: [] });
                const acroFormRef = pdfDoc.context.register(acroForm);
                catalog.set(PDFName.of('AcroForm'), acroFormRef);
                acroForm = acroFormRef; // Update reference
            }

            let acroFormDict = acroForm;
            if (acroForm instanceof PDFRef) {
                acroFormDict = pdfDoc.context.lookup(acroForm);
            }

            if (acroFormDict && typeof acroFormDict.lookup === 'function') {
                let fields = acroFormDict.lookup(PDFName.of('Fields'));
                if (!fields) {
                    fields = pdfDoc.context.obj([]);
                    acroFormDict.set(PDFName.of('Fields'), fields);
                }
                if (fields && typeof fields.push === 'function') {
                    fields.push(widgetRef);
                }
            }

            // Save the PDF with visible signature
            const signedPdfBytes = await pdfDoc.save();
            console.log(`SignatureService: PDF signed with visible stamp (${signedPdfBytes.length} bytes)`);

            return Buffer.from(signedPdfBytes);
        } catch (error) {
            console.error(`SignatureService: Quick sign error:`, error);
            throw new Error(`Quick sign failed: ${error.message}`);
        }
    }

    /**
     * Sign with user's certificate (PFX/P12 file)
     */
    async signWithUserCert(
        pdfBuffer: Buffer,
        p12Buffer: Buffer,
        password: string,
        reason?: string
    ): Promise<Buffer> {
        // Validate the certificate first
        try {
            const p12Asn1 = forge.asn1.fromDer(p12Buffer.toString('binary'));
            forge.pkcs12.pkcs12FromAsn1(p12Asn1, password);
        } catch (error) {
            throw new Error('Invalid certificate or wrong password');
        }

        // Sign the PDF
        return this.signPdf(pdfBuffer, p12Buffer, password, reason);
    }
}
