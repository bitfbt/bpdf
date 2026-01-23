import { Controller, Post, Body, Res, UploadedFile, UseInterceptors, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { SignatureService } from './signature.service';

@Controller('api/signature')
export class SignatureController {
    constructor(private readonly signatureService: SignatureService) { }

    /**
     * Quick sign - generates self-signed certificate and signs PDF
     */
    @Post('quick-sign')
    @UseInterceptors(FileInterceptor('file'))
    async quickSign(
        @UploadedFile() file: Express.Multer.File,
        @Body() body: { name: string; email: string; reason?: string; page?: string; x?: string; y?: string; width?: string; height?: string },
        @Res() res: Response,
    ) {
        if (!file) {
            throw new BadRequestException('PDF file is required');
        }
        if (!body.name || !body.email) {
            throw new BadRequestException('Name and email are required');
        }

        try {
            const position = body.page && body.x && body.y ? {
                page: parseInt(body.page, 10),
                x: parseFloat(body.x),
                y: parseFloat(body.y),
                width: body.width ? parseFloat(body.width) : undefined,
                height: body.height ? parseFloat(body.height) : undefined
            } : undefined;

            const signedPdf = await this.signatureService.quickSign(
                file.buffer,
                body.name,
                body.email,
                body.reason,
                position
            );

            res.set({
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="signed_${file.originalname}"`,
                'Content-Length': signedPdf.length,
            });

            res.send(signedPdf);
        } catch (error) {
            console.error('Quick sign error:', error);
            res.status(500).json({ message: 'Failed to sign PDF', error: error.message });
        }
    }

    /**
     * Sign with user's certificate (PFX/P12 file)
     */
    @Post('sign-with-cert')
    @UseInterceptors(FileInterceptor('file'))
    async signWithCert(
        @UploadedFile() file: Express.Multer.File,
        @Body() body: { certBase64: string; certPassword: string; reason?: string },
        @Res() res: Response,
    ) {
        if (!file) {
            throw new BadRequestException('PDF file is required');
        }
        if (!body.certBase64 || !body.certPassword) {
            throw new BadRequestException('Certificate and password are required');
        }

        try {
            // Decode certificate from base64
            const certBuffer = Buffer.from(body.certBase64, 'base64');

            const signedPdf = await this.signatureService.signWithUserCert(
                file.buffer,
                certBuffer,
                body.certPassword,
                body.reason
            );

            res.set({
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="signed_${file.originalname}"`,
                'Content-Length': signedPdf.length,
            });

            res.send(signedPdf);
        } catch (error) {
            console.error('Sign with cert error:', error);
            res.status(500).json({ message: error.message || 'Failed to sign PDF' });
        }
    }
}
