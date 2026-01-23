import { Controller, Post, UseInterceptors, UploadedFiles, Res, Body, BadRequestException } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { MergeService } from './merge.service';

@Controller('api/merge')
export class MergeController {
    constructor(private readonly mergeService: MergeService) { }

    @Post()
    @UseInterceptors(FilesInterceptor('files', 50, {
        limits: { fileSize: 50 * 1024 * 1024 }, // 50MB per file
        fileFilter: (req, file, cb) => {
            const allowed = ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'txt', 'docx'];
            const ext = file.originalname.split('.').pop()?.toLowerCase() || '';
            if (allowed.includes(ext)) {
                cb(null, true);
            } else {
                cb(new BadRequestException(`Unsupported file type: ${ext}`), false);
            }
        }
    }))
    async mergeFiles(
        @UploadedFiles() files: Express.Multer.File[],
        @Body('rotations') rotationsJson: string,
        @Res() res: Response,
    ) {
        if (!files || files.length === 0) {
            throw new BadRequestException('No files provided');
        }

        // Parse rotations (degrees for each file)
        let rotations: number[] = [];
        try {
            if (rotationsJson) {
                rotations = JSON.parse(rotationsJson);
            }
        } catch (e) {
            console.log('MergeController: Could not parse rotations, using defaults');
        }

        console.log(`MergeController: Merging ${files.length} files with rotations: ${rotations.join(', ')}`);

        try {
            const mergedPdf = await this.mergeService.mergeFiles(files, rotations);

            res.set({
                'Content-Type': 'application/pdf',
                'Content-Disposition': 'attachment; filename="merged.pdf"',
                'Content-Length': mergedPdf.length,
            });

            res.send(mergedPdf);
        } catch (error) {
            console.error('MergeController: Error merging files', error);
            res.status(500).json({ message: 'Failed to merge files', error: error.message });
        }
    }
}
