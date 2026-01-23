import { Injectable } from '@nestjs/common';
import { PDFDocument, rgb, StandardFonts, degrees } from 'pdf-lib';
import * as fs from 'fs';
import * as cp from 'child_process';
import * as path from 'path';
import * as os from 'os';

@Injectable()
export class MergeService {

    /**
     * Merge multiple files into a single PDF
     * Supports: PDF, Images (PNG, JPG), TXT
     * @param files - Array of uploaded files
     * @param rotations - Array of rotation degrees (0, 90, 180, 270) for each file
     */
    async mergeFiles(files: Express.Multer.File[], rotations: number[] = []): Promise<Buffer> {
        const mergedPdf = await PDFDocument.create();

        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const rotation = rotations[i] || 0;
            const ext = this.getExtension(file.originalname).toLowerCase();
            const buffer = file.buffer;

            try {
                if (ext === 'pdf') {
                    await this.addPdfPages(mergedPdf, buffer, rotation);
                } else if (['png', 'jpg', 'jpeg'].includes(ext)) {
                    await this.addImagePage(mergedPdf, buffer, ext, rotation);
                } else if (ext === 'txt') {
                    await this.addTextPage(mergedPdf, buffer);
                } else if (ext === 'docx') {
                    await this.addDocxPage(mergedPdf, buffer);
                } else {
                    console.warn(`MergeService: Unsupported format: ${ext}`);
                }
            } catch (error) {
                console.error(`MergeService: Error processing ${file.originalname}:`, error.message);
            }
        }

        const pdfBytes = await mergedPdf.save();
        return Buffer.from(pdfBytes);
    }

    /**
     * Add all pages from a PDF document with optional rotation
     */
    private async addPdfPages(mergedPdf: PDFDocument, buffer: Buffer, rotation: number = 0): Promise<void> {
        const srcPdf = await PDFDocument.load(buffer);
        const pageIndices = srcPdf.getPageIndices();
        const copiedPages = await mergedPdf.copyPages(srcPdf, pageIndices);
        copiedPages.forEach(page => {
            if (rotation !== 0) {
                page.setRotation(degrees(rotation));
            }
            mergedPdf.addPage(page);
        });
    }

    /**
     * Add an image as a full page with optional rotation
     */
    private async addImagePage(mergedPdf: PDFDocument, buffer: Buffer, ext: string, rotation: number = 0): Promise<void> {
        let image;
        if (ext === 'png') {
            image = await mergedPdf.embedPng(buffer);
        } else {
            image = await mergedPdf.embedJpg(buffer);
        }

        // Create a page sized to the image (max A4-ish dimensions)
        const maxWidth = 595; // A4 width in points
        const maxHeight = 842; // A4 height in points

        let width = image.width;
        let height = image.height;

        // Scale down if image is larger than A4
        if (width > maxWidth || height > maxHeight) {
            const scale = Math.min(maxWidth / width, maxHeight / height);
            width = width * scale;
            height = height * scale;
        }

        const page = mergedPdf.addPage([width, height]);
        page.drawImage(image, {
            x: 0,
            y: 0,
            width: width,
            height: height,
        });

        // Apply rotation if specified
        if (rotation !== 0) {
            page.setRotation(degrees(rotation));
        }
    }

    /**
     * Add text content as a PDF page
     */
    private async addTextPage(mergedPdf: PDFDocument, buffer: Buffer): Promise<void> {
        const text = buffer.toString('utf-8');
        const font = await mergedPdf.embedFont(StandardFonts.Courier);
        const fontSize = 10;
        const lineHeight = fontSize * 1.2;
        const margin = 50;
        const pageWidth = 595;
        const pageHeight = 842;
        const maxLineWidth = pageWidth - (margin * 2);

        // Split text into lines
        const lines = text.split('\n');
        const wrappedLines: string[] = [];

        for (const line of lines) {
            // Wrap long lines
            if (font.widthOfTextAtSize(line, fontSize) > maxLineWidth) {
                const words = line.split(' ');
                let currentLine = '';
                for (const word of words) {
                    const testLine = currentLine ? `${currentLine} ${word}` : word;
                    if (font.widthOfTextAtSize(testLine, fontSize) > maxLineWidth) {
                        if (currentLine) wrappedLines.push(currentLine);
                        currentLine = word;
                    } else {
                        currentLine = testLine;
                    }
                }
                if (currentLine) wrappedLines.push(currentLine);
            } else {
                wrappedLines.push(line);
            }
        }

        // Calculate how many lines fit per page
        const linesPerPage = Math.floor((pageHeight - margin * 2) / lineHeight);

        // Create pages
        for (let i = 0; i < wrappedLines.length; i += linesPerPage) {
            const pageLines = wrappedLines.slice(i, i + linesPerPage);
            const page = mergedPdf.addPage([pageWidth, pageHeight]);

            let y = pageHeight - margin;
            for (const line of pageLines) {
                page.drawText(line, {
                    x: margin,
                    y: y,
                    size: fontSize,
                    font: font,
                    color: rgb(0, 0, 0),
                });
                y -= lineHeight;
            }
        }
    }

    /**
     * Extract text from DOCX and add as PDF page (Text-only fallback)
     */
    private async addDocxPage(mergedPdf: PDFDocument, buffer: Buffer): Promise<void> {
        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'beyond_pdf_docx_'));
        const docxPath = path.join(tempDir, 'source.zip');
        const extractDir = path.join(tempDir, 'extract');

        try {
            console.log('MergeService: Extracting text from DOCX...');
            fs.writeFileSync(docxPath, buffer);

            // Unzip using PowerShell (Windows native)
            try {
                cp.execSync(`powershell -Command "Expand-Archive -Path '${docxPath}' -DestinationPath '${extractDir}' -Force"`, {
                    timeout: 10000 // 10s timeout
                });
            } catch (psError) {
                console.error('MergeService: PowerShell Unzip failed', psError);
                throw new Error('Failed to extract DOCX');
            }

            const docXmlPath = path.join(extractDir, 'word', 'document.xml');
            if (fs.existsSync(docXmlPath)) {
                let xmlContent = fs.readFileSync(docXmlPath, 'utf-8');

                // Simple regex to extract text paragraphs
                // Treat </w:p> as newline
                xmlContent = xmlContent.replace(/<\/w:p>/g, '\n');

                // Remove all tags
                let text = xmlContent.replace(/<[^>]+>/g, '');

                // Decode entities
                text = text.replace(/&lt;/g, '<')
                    .replace(/&gt;/g, '>')
                    .replace(/&amp;/g, '&')
                    .replace(/&quot;/g, '"')
                    .replace(/&apos;/g, "'");

                // Sanitize for StandardFonts
                // 1. Remove BOM
                text = text.replace(/\uFEFF/g, '');

                // 2. Replace common Unicode chars not in WinAnsi
                text = text.replace(/[\u2018\u2019]/g, "'") // Smart quotes
                    .replace(/[\u201C\u201D]/g, '"')
                    .replace(/[\u2013\u2014]/g, '-') // Dashes
                    .replace(/\u2026/g, '...');      // Ellipsis

                // 3. Remove/Replace unsupported chars (keep simple ASCII/Latin)
                // StandardFont WinAnsi supports roughly range 32-255 (not full Unicode)
                // We'll replace anything outside typical range with '?'
                text = text.replace(/[^\x00-\xFF]/g, '?');

                console.log(`MergeService: Extracted ${text.length} chars from DOCX`);
                await this.addTextPage(mergedPdf, Buffer.from(text, 'utf-8'));
            } else {
                console.warn('MergeService: document.xml not found in DOCX');
                await this.addTextPage(mergedPdf, Buffer.from('[Error: Invalid DOCX structure]', 'utf-8'));
            }
        } catch (error) {
            console.error('MergeService: Error parsing DOCX', error);
            await this.addTextPage(mergedPdf, Buffer.from(`[Error parsing DOCX: ${error.message}]`, 'utf-8'));
        } finally {
            try {
                // Cleanup
                fs.rmSync(tempDir, { recursive: true, force: true });
            } catch (cleanupErr) {
                console.warn('MergeService: Failed to cleanup temp dir', cleanupErr);
            }
        }
    }

    private getExtension(filename: string): string {
        const parts = filename.split('.');
        return parts.length > 1 ? parts[parts.length - 1] : '';
    }
}
