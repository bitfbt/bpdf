import { Injectable, NotFoundException } from '@nestjs/common';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import * as fs from 'fs';
import * as path from 'path';

// Helper for color parsing
const parseColor = (color: string) => {
    if (!color) return rgb(0, 0, 0);
    // Handle hex format
    if (color.startsWith('#')) {
        const r = parseInt(color.slice(1, 3), 16) / 255;
        const g = parseInt(color.slice(3, 5), 16) / 255;
        const b = parseInt(color.slice(5, 7), 16) / 255;
        if (isNaN(r) || isNaN(g) || isNaN(b)) return rgb(0, 0, 0);
        return rgb(r, g, b);
    }
    // Handle rgb() format
    const rgbResult = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/i.exec(color);
    if (rgbResult) {
        return rgb(parseInt(rgbResult[1]) / 255, parseInt(rgbResult[2]) / 255, parseInt(rgbResult[3]) / 255);
    }
    return rgb(0, 0, 0);
};

@Injectable()
export class PdfService {
    private uploadsDir = path.join(__dirname, '..', '..', 'uploads');

    async modifyPdf(filename: string, annotations: any[]): Promise<Uint8Array> {
        const filePath = path.join(this.uploadsDir, filename);

        if (!fs.existsSync(filePath)) {
            throw new NotFoundException('Original PDF file not found');
        }

        // 1. Separate Python-handled annotations (text-replace) from others
        const pythonAnnotations = annotations.filter(a => a.type === 'text-replace');
        const otherAnnotations = annotations.filter(a => a.type !== 'text-replace');

        let currentPdfPath = filePath;
        let cleanupTempFiles: string[] = [];

        // 2. Process with Python (PyMuPDF) if needed for real text editing
        if (pythonAnnotations.length > 0) {
            console.log(`PdfService: Processing ${pythonAnnotations.length} text replacements with Python...`);
            const timestamp = Date.now();
            const pythonOutputPath = path.join(this.uploadsDir, `temp_py_${timestamp}_${filename}`);
            const jsonPath = path.join(this.uploadsDir, `changes_${timestamp}_${Math.random().toString(36).substring(7)}.json`);

            try {
                // Write changes to JSON
                fs.writeFileSync(jsonPath, JSON.stringify(pythonAnnotations));
                cleanupTempFiles.push(jsonPath);

                // Construct Python command
                const scriptPath = path.join(__dirname, '..', '..', 'scripts', 'edit_pdf.py');
                const { execSync } = require('child_process');

                // Ensure paths are quoted to handle spaces
                // Use -u for unbuffered output to capture print statements
                const pythonCmd = `python -u "${scriptPath}" "${currentPdfPath}" "${pythonOutputPath}" "${jsonPath}"`;

                console.log('PdfService: Executing Python command...');
                // Capture stdout/stderr to see debug prints
                const pythonOutput = execSync(pythonCmd, { encoding: 'utf8' });
                console.log('----- PYTHON OUTPUT START -----');
                console.log(pythonOutput);
                console.log('----- PYTHON OUTPUT END -----');

                if (fs.existsSync(pythonOutputPath)) {
                    // Update current path to point to the modified file
                    currentPdfPath = pythonOutputPath;
                    cleanupTempFiles.push(pythonOutputPath);
                    console.log('PdfService: Python text replacement successful');
                } else {
                    console.error('PdfService: Python script finished but output file missing');
                }
            } catch (e) {
                console.error('PdfService: Python execution failed', e);
                // Fallback or just log error?
                // If Python failed, we haven't modified the file, so currentPdfPath is still original.
                // We could try to fall back to pdf-lib logic if we kept it, but robust approach is to report error.
            }
        }

        // 3. Load the PDF (either original or Python-modified) into pdf-lib
        // We use pdf-lib for remaining annotations (shapes, images, etc.) which it handles well
        const existingPdfBytes = fs.readFileSync(currentPdfPath);
        const pdfDoc = await PDFDocument.load(existingPdfBytes);
        const pages = pdfDoc.getPages();

        // Embed fonts
        const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

        for (const ann of otherAnnotations) {
            const pageIndex = (ann.pageNum || 1) - 1;
            if (pageIndex < 0 || pageIndex >= pages.length) continue;

            const page = pages[pageIndex];
            const pageHeight = page.getHeight();
            const scale = ann.scale || 1;

            try {
                // ===== ADD TEXT (NEW TEXT) =====
                // Note: 'text-replace' is now handled by Python. 'add-text' is for brand new text boxes?
                // Depending on frontend implementation 'add-text' might also want Python if we want it "real".
                // But usually 'add-text' is overlay. Let's keep it in pdf-lib for now unless it conflicts.
                if (ann.type === 'add-text' || ann.type === 'text') {
                    const fontSize = (ann.fontSize || 16) / scale;
                    const pdfX = ann.x / scale;
                    const pdfY = pageHeight - (ann.y / scale) - fontSize;

                    const textColor = parseColor(ann.color || ann.fill || '#000000');
                    const font = (ann.fontStyle || '').includes('bold') ? helveticaBold : helvetica;

                    page.drawText(ann.text || '', {
                        x: pdfX,
                        y: pdfY,
                        size: fontSize,
                        font: font,
                        color: textColor,
                    });
                    console.log(`PdfService: Drew add-text at ${pdfX}, ${pdfY}`);
                }

                // ===== REDACTION (Rectangle) =====
                else if (ann.type === 'eraser-rect' || ann.type === 'redact') {
                    const color = ann.color ? parseColor(ann.color) : rgb(0, 0, 0);
                    const pdfY = pageHeight - (ann.y / scale) - (ann.height / scale);

                    page.drawRectangle({
                        x: ann.x / scale,
                        y: pdfY,
                        width: ann.width / scale,
                        height: ann.height / scale,
                        color: color,
                    });
                }

                // ===== DRAWING SHAPES =====
                else if (ann.type === 'drawing-shape') {
                    const color = parseColor(ann.stroke || '#000000');
                    const strokeWidth = (ann.strokeWidth || 2) / scale;

                    if (ann.shapeType === 'line' || ann.shapeType === 'arrow') {
                        const points = ann.points || [];
                        if (points.length >= 4) {
                            const x1 = points[0] / scale;
                            const y1 = pageHeight - (points[1] / scale);
                            const x2 = points[2] / scale;
                            const y2 = pageHeight - (points[3] / scale);

                            page.drawLine({
                                start: { x: x1, y: y1 },
                                end: { x: x2, y: y2 },
                                thickness: strokeWidth,
                                color: color,
                            });

                            // Arrowhead
                            if (ann.shapeType === 'arrow') {
                                const angle = Math.atan2(y2 - y1, x2 - x1);
                                const arrowLen = 12 / scale;
                                page.drawLine({
                                    start: { x: x2, y: y2 },
                                    end: { x: x2 - arrowLen * Math.cos(angle - Math.PI / 6), y: y2 - arrowLen * Math.sin(angle - Math.PI / 6) },
                                    thickness: strokeWidth,
                                    color: color,
                                });
                                page.drawLine({
                                    start: { x: x2, y: y2 },
                                    end: { x: x2 - arrowLen * Math.cos(angle + Math.PI / 6), y: y2 - arrowLen * Math.sin(angle + Math.PI / 6) },
                                    thickness: strokeWidth,
                                    color: color,
                                });
                            }
                        }
                    } else if (ann.shapeType === 'rect') {
                        const pdfY = pageHeight - (ann.y / scale) - (ann.height / scale);
                        page.drawRectangle({
                            x: ann.x / scale,
                            y: pdfY,
                            width: ann.width / scale,
                            height: ann.height / scale,
                            borderColor: color,
                            borderWidth: strokeWidth,
                        });
                    } else if (ann.shapeType === 'ellipse') {
                        // Approximate with rectangle for now (pdf-lib doesn't have native ellipse)
                        const x = (ann.x - (ann.radiusX || 0)) / scale;
                        const y = pageHeight - ((ann.y + (ann.radiusY || 0)) / scale);
                        page.drawRectangle({
                            x: x,
                            y: y,
                            width: ((ann.radiusX || 0) * 2) / scale,
                            height: ((ann.radiusY || 0) * 2) / scale,
                            borderColor: color,
                            borderWidth: strokeWidth,
                        });
                    }
                    // Log basic shape info
                    if (ann.shapeType === 'rect') {
                        console.log(`PdfService: Drew shape rect at (${ann.x / scale}, ${pageHeight - (ann.y / scale) - (ann.height / scale)}) size (${ann.width / scale}x${ann.height / scale})`);
                    } else {
                        console.log(`PdfService: Drew shape ${ann.shapeType}`);
                    }
                }

                // ===== DRAWING LINES (Freehand) =====
                else if (ann.type === 'drawing-line') {
                    const points = ann.points || [];
                    if (points.length >= 4) {
                        const color = parseColor(ann.stroke || '#000000');
                        const strokeWidth = (ann.strokeWidth || 3) / scale;

                        for (let i = 0; i < points.length - 2; i += 2) {
                            const x1 = points[i] / scale;
                            const y1 = pageHeight - (points[i + 1] / scale);
                            const x2 = points[i + 2] / scale;
                            const y2 = pageHeight - (points[i + 3] / scale);

                            page.drawLine({
                                start: { x: x1, y: y1 },
                                end: { x: x2, y: y2 },
                                thickness: strokeWidth,
                                color: color,
                            });
                        }
                    }
                }

                // ===== IMAGE / SIGNATURE =====
                else if (ann.type === 'image' || ann.type === 'signature') {
                    if (ann.dataUrl) {
                        let embeddedImage;
                        if (ann.dataUrl.startsWith('data:image/jpeg') || ann.dataUrl.startsWith('data:image/jpg')) {
                            embeddedImage = await pdfDoc.embedJpg(ann.dataUrl);
                        } else {
                            embeddedImage = await pdfDoc.embedPng(ann.dataUrl);
                        }

                        const imgWidth = ann.width / scale;
                        const imgHeight = ann.height / scale;
                        const imgX = ann.x / scale;
                        const pdfY = pageHeight - (ann.y / scale) - imgHeight;

                        page.drawImage(embeddedImage, {
                            x: imgX,
                            y: pdfY,
                            width: imgWidth,
                            height: imgHeight,
                        });
                        console.log(`PdfService: Embedded image at ${imgX}, ${pdfY}`);
                    }
                }

            } catch (annError) {
                console.error(`PdfService: Error processing annotation type ${ann.type}:`, annError);
            }
        }

        const pdfBytes = await pdfDoc.save();

        // Cleanup temporary files
        cleanupTempFiles.forEach(file => {
            if (fs.existsSync(file)) {
                try {
                    fs.unlinkSync(file);
                } catch (e) {
                    console.error(`PdfService: Warning - failed to cleanup ${file}`, e);
                }
            }
        });

        return pdfBytes;
    }

    /**
     * Compress a PDF using Ghostscript for real compression
     * Falls back to basic pdf-lib optimization if Ghostscript is not available
     */
    async compressPdf(pdfBuffer: Buffer, quality: string): Promise<Uint8Array> {
        console.log(`PdfService: Compressing PDF with quality: ${quality}`);

        const tempDir = path.join(__dirname, '..', '..', 'temp');
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
        }

        const inputPath = path.join(tempDir, `input_${Date.now()}.pdf`);
        const outputPath = path.join(tempDir, `output_${Date.now()}.pdf`);

        try {
            // Write input file
            fs.writeFileSync(inputPath, pdfBuffer);

            // Ghostscript quality settings
            const qualitySettings: Record<string, string> = {
                'low': '/screen',      // 72 dpi - smallest size
                'medium': '/ebook',    // 150 dpi - good balance
                'high': '/printer',    // 300 dpi - high quality
            };

            const pdfSetting = qualitySettings[quality] || '/ebook';

            // Try to run Ghostscript
            const { execSync } = require('child_process');

            // Try different Ghostscript executable names
            const gsCommands = ['gswin64c', 'gswin32c', 'gs'];
            let gsFound = false;

            for (const gsCmd of gsCommands) {
                try {
                    const command = `${gsCmd} -sDEVICE=pdfwrite -dCompatibilityLevel=1.4 ` +
                        `-dPDFSETTINGS=${pdfSetting} -dNOPAUSE -dQUIET -dBATCH ` +
                        `-sOutputFile="${outputPath}" "${inputPath}"`;

                    execSync(command, { timeout: 60000 });
                    gsFound = true;
                    break;
                } catch (err) {
                    // Try next command
                    continue;
                }
            }

            if (gsFound && fs.existsSync(outputPath)) {
                const compressedBytes = fs.readFileSync(outputPath);
                console.log(`PdfService: Ghostscript compression - Original: ${pdfBuffer.length}, Compressed: ${compressedBytes.length}`);

                // Cleanup
                fs.unlinkSync(inputPath);
                fs.unlinkSync(outputPath);

                return new Uint8Array(compressedBytes);
            } else {
                // Ghostscript not available - fallback to basic pdf-lib optimization
                console.log('PdfService: Ghostscript not found, using basic optimization');

                // Cleanup input file
                if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
                if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);

                // Use pdf-lib basic optimization (won't compress images but cleans up structure)
                const pdfDoc = await PDFDocument.load(pdfBuffer, { updateMetadata: false });
                const optimizedBytes = await pdfDoc.save({ useObjectStreams: true });

                console.log(`PdfService: Basic optimization - Original: ${pdfBuffer.length}, Result: ${optimizedBytes.length}`);

                // If no size reduction, throw informative error
                if (optimizedBytes.length >= pdfBuffer.length * 0.95) {
                    throw new Error('GHOSTSCRIPT_REQUIRED: For significant PDF compression, Ghostscript must be installed. Download from https://www.ghostscript.com/releases/gsdnld.html');
                }

                return optimizedBytes;
            }
        } catch (error) {
            // Cleanup on error
            if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
            if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
            throw error;
        }
    }

    /**
     * Password protect a PDF
     */
    async protectPdf(pdfBuffer: Buffer, password: string): Promise<Uint8Array> {
        console.log(`PdfService: Protecting PDF with password`);

        // Use muhammara for encryption (reliable C++ binding)
        const muhammara = require('muhammara');

        const tempDir = path.join(__dirname, '..', '..', 'temp');
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
        }

        const inputPath = path.join(tempDir, `input_${Date.now()}.pdf`);
        const outputPath = path.join(tempDir, `protected_${Date.now()}.pdf`);

        try {
            // Write input file
            fs.writeFileSync(inputPath, pdfBuffer);

            // Encrypt PDF using muhammara
            // recrypt(sourcePath, destPath, options)
            muhammara.recrypt(inputPath, outputPath, {
                userPassword: password,  // Correct key
                ownerPassword: password, // Use same password for owner for simplicity
                userProtectionFlag: 4    // Print enabled
            });

            if (!fs.existsSync(outputPath)) {
                throw new Error('Encryption failed - output file not created');
            }

            // Read the protected file
            const protectedBytes = fs.readFileSync(outputPath);
            console.log(`PdfService: PDF protected successfully (${protectedBytes.length} bytes)`);

            // Cleanup
            fs.unlinkSync(inputPath);
            fs.unlinkSync(outputPath);

            return new Uint8Array(protectedBytes);

        } catch (error) {
            console.error('Protection error:', error);
            // Cleanup on error
            if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
            if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
            throw new Error(`Failed to protect PDF: ${error.message}`);
        }
    }
    /**
     * Extract text layers and create a clean background PDF
     */
    async extractLayers(filename: string): Promise<any> {
        console.log(`PdfService: Extracting layers for ${filename}`);

        const filePath = path.join(this.uploadsDir, filename);
        if (!fs.existsSync(filePath)) {
            throw new NotFoundException('Original PDF file not found');
        }

        const scriptPath = path.join(__dirname, '..', '..', 'scripts', 'extract_layers.py');
        const { execSync } = require('child_process');

        try {
            // Run python script
            // Usage: python extract_layers.py <input> <output_dir>
            const pythonCmd = `python "${scriptPath}" "${filePath}" "${this.uploadsDir}"`;
            const output = execSync(pythonCmd, { encoding: 'utf8' });

            // Parse JSON output from script
            try {
                // Find JSON in output (in case of extra prints)
                // The script prints result JSON at end usually
                const lines = output.trim().split('\n');
                const lastLine = lines[lines.length - 1];
                const result = JSON.parse(lastLine);

                if (result.error) {
                    throw new Error(result.error);
                }
                return result;
            } catch (parseError) {
                console.error('Failed to parse Python output:', output);
                throw new Error('Failed to parse layer extraction result');
            }

        } catch (error) {
            console.error('Layer extraction failed:', error);
            throw new Error(`Layer extraction failed: ${error.message}`);
        }
    }

    async unlockPdf(pdfBuffer: Buffer, password: string): Promise<Uint8Array> {
        console.log(`PdfService: Unlocking PDF with password`);

        // Use muhammara for decryption
        const muhammara = require('muhammara');

        const tempDir = path.join(__dirname, '..', '..', 'temp');
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
        }

        const inputPath = path.join(tempDir, `locked_${Date.now()}.pdf`);
        const outputPath = path.join(tempDir, `unlocked_${Date.now()}.pdf`);

        try {
            // Write input file
            fs.writeFileSync(inputPath, pdfBuffer);

            // Decrypt PDF using muhammara
            // recrypt(sourcePath, destPath, options)
            // To remove password, we just recrypt without providing new passwords
            muhammara.recrypt(inputPath, outputPath, {
                password: password // Provide current password to open it
            });

            if (!fs.existsSync(outputPath)) {
                throw new Error('Decryption failed - output file not created. Check password.');
            }

            // Read the unlocked file
            const unlockedBytes = fs.readFileSync(outputPath);
            console.log(`PdfService: PDF unlocked successfully (${unlockedBytes.length} bytes)`);

            // Cleanup
            fs.unlinkSync(inputPath);
            fs.unlinkSync(outputPath);

            return new Uint8Array(unlockedBytes);

        } catch (error) {
            console.error('Unlock error:', error);
            // Cleanup on error
            if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
            if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
            throw new Error(`Failed to unlock PDF: ${error.message}`);
        }
    }
}
