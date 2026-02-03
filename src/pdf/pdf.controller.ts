import { Controller, Post, Body, Res, UseGuards, BadRequestException, UseInterceptors, UploadedFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { PdfService } from './pdf.service';
import { AuthGuard } from '@nestjs/passport';

@Controller('api/pdf')
export class PdfController {
    constructor(private readonly pdfService: PdfService) { }

    @Post('generate')
    // Auth removed for local dev - in production, re-add @UseGuards(AuthGuard('jwt'))
    async generatePdf(
        @Body() body: { filename: string; annotations: any[] },
        @Res() res: Response,
    ) {
        if (!body.filename) {
            throw new BadRequestException('Filename is required');
        }

        try {
            console.log('Received PDF Generation Request. Filename:', body.filename);
            console.log('Annotations Payload:', JSON.stringify(body.annotations, null, 2));

            const pdfBytes = await this.pdfService.modifyPdf(body.filename, body.annotations || []);

            res.set({
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="edited_${body.filename}"`,
                'Content-Length': pdfBytes.length,
            });

            res.send(Buffer.from(pdfBytes));
        } catch (error) {
            console.error('PDF Generation Error:', error);
            res.status(500).json({ message: 'Failed to generate PDF', error: error.message });
        }
    }

    @Post('compress')
    @UseInterceptors(FileInterceptor('file'))
    async compressPdf(
        @UploadedFile() file: Express.Multer.File,
        @Body() body: { quality: string },
        @Res() res: Response,
    ) {
        if (!file) {
            throw new BadRequestException('PDF file is required');
        }

        try {
            const quality = body.quality || 'medium';
            const compressedBytes = await this.pdfService.compressPdf(file.buffer, quality);

            res.set({
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="compressed_${file.originalname}"`,
                'Content-Length': compressedBytes.length,
            });

            res.send(Buffer.from(compressedBytes));
        } catch (error) {
            console.error('PDF Compression Error:', error);
            res.status(500).json({ message: 'Failed to compress PDF', error: error.message });
        }
    }

    @Post('protect')
    @UseInterceptors(FileInterceptor('file'))
    async protectPdf(
        @UploadedFile() file: Express.Multer.File,
        @Body() body: { password: string },
        @Res() res: Response,
    ) {
        if (!file) {
            throw new BadRequestException('PDF file is required');
        }
        if (!body.password) {
            throw new BadRequestException('Password is required');
        }

        try {
            const protectedBytes = await this.pdfService.protectPdf(file.buffer, body.password);

            res.set({
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="protected_${file.originalname}"`,
                'Content-Length': protectedBytes.length,
            });

            res.send(Buffer.from(protectedBytes));
        } catch (error) {
            console.error('PDF Protection Error:', error);
            res.status(500).json({ message: 'Failed to protect PDF', error: error.message });
        }
    }

    @Post('unlock')
    @UseInterceptors(FileInterceptor('file'))
    async unlockPdf(
        @UploadedFile() file: Express.Multer.File,
        @Body() body: { password: string },
        @Res() res: Response,
    ) {
        if (!file) {
            throw new BadRequestException('PDF file is required');
        }
        if (!body.password) {
            throw new BadRequestException('Password is required');
        }

        try {
            const unlockedBytes = await this.pdfService.unlockPdf(file.buffer, body.password);

            res.set({
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="unlocked_${file.originalname}"`,
                'Content-Length': unlockedBytes.length,
            });

            res.send(Buffer.from(unlockedBytes));
        } catch (error) {
            console.error('PDF Unlock Error:', error);
            res.status(500).json({ message: 'Failed to unlock PDF. Please check the password.', error: error.message });
        }
    }
    @Post('extract-layers')
    async extractLayers(
        @Body() body: { filename: string },
        @Res() res: Response,
    ) {
        if (!body.filename) {
            throw new BadRequestException('Filename is required');
        }

        try {
            const result = await this.pdfService.extractLayers(body.filename);
            res.status(200).json(result);
        } catch (error) {
            console.error('Layer Extraction Error:', error);
            res.status(500).json({ message: 'Failed to extract layers', error: error.message });
        }
    }
}
