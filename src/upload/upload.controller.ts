import { Controller, Post, UseInterceptors, UploadedFile, BadRequestException, Inject } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import * as os from 'os';
import { isSupabaseMode, isLocalMode } from '../config/storage.config';
import { FILE_STORAGE, IFileStorage } from '../storage/interfaces/file-storage.interface';

// Use /tmp for serverless environments (Vercel), local uploads dir otherwise
const isServerless = process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME;
const uploadDir = isServerless ? join(os.tmpdir(), 'uploads') : './uploads';

// Create upload directory
try {
    if (!existsSync(uploadDir)) {
        mkdirSync(uploadDir, { recursive: true });
    }
    console.log(`UploadController: Using upload directory: ${uploadDir}`);
} catch (e) {
    console.error('UploadController: Failed to create upload dir:', e);
}

@Controller('upload')
export class UploadController {
    constructor(
        @Inject(FILE_STORAGE) private fileStorage: IFileStorage,
    ) { }

    @Post()
    @UseInterceptors(FileInterceptor('pdfFile', {
        storage: diskStorage({
            destination: (req, file, cb) => {
                // Ensure directory exists at request time
                if (!existsSync(uploadDir)) {
                    mkdirSync(uploadDir, { recursive: true });
                }
                cb(null, uploadDir);
            },
            filename: (req, file, cb) => {
                const randomName = Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
                cb(null, randomName);
            },
        }),
        fileFilter: (req, file, cb) => {
            if (!file.originalname.match(/\.(pdf)$/i)) {
                return cb(new BadRequestException('Only PDF files are allowed!'), false);
            }
            cb(null, true);
        },
        limits: {
            fileSize: 50 * 1024 * 1024, // 50MB limit
        }
    }))
    async uploadFile(@UploadedFile() file: Express.Multer.File) {
        if (!file) {
            throw new BadRequestException('File is not a PDF or upload failed');
        }

        console.log(`UploadController: Uploaded file ${file.filename} to ${file.path}`);

        // For Supabase mode in production, we could upload to Supabase Storage here
        // For now, we keep it local/tmp and the PDF service reads from there

        return {
            filename: file.filename,
            path: file.path, // Return actual path for PDF service
            message: 'File uploaded successfully'
        };
    }
}

