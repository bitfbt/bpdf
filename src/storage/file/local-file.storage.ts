import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { IFileStorage } from '../interfaces/file-storage.interface';
import { StorageConfig } from '../../config/storage.config';

@Injectable()
export class LocalFileStorage implements IFileStorage {
    private baseDir: string;

    constructor() {
        this.baseDir = StorageConfig.local.uploadsDir;
        // Ensure base directory exists
        if (!fs.existsSync(this.baseDir)) {
            fs.mkdirSync(this.baseDir, { recursive: true });
        }
    }

    private getUserDir(userId: string): string {
        const userDir = path.join(this.baseDir, userId);
        if (!fs.existsSync(userDir)) {
            fs.mkdirSync(userDir, { recursive: true });
        }
        return userDir;
    }

    async save(userId: string, filename: string, buffer: Buffer): Promise<string> {
        const userDir = this.getUserDir(userId);
        const filePath = path.join(userDir, filename);
        fs.writeFileSync(filePath, buffer);
        console.log(`LocalFileStorage: Saved ${filePath}`);
        return filePath;
    }

    async get(userId: string, filename: string): Promise<Buffer> {
        const filePath = path.join(this.getUserDir(userId), filename);
        if (!fs.existsSync(filePath)) {
            throw new Error(`File not found: ${filePath}`);
        }
        return fs.readFileSync(filePath);
    }

    async delete(userId: string, filename: string): Promise<void> {
        const filePath = path.join(this.getUserDir(userId), filename);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            console.log(`LocalFileStorage: Deleted ${filePath}`);
        }
    }

    async exists(userId: string, filename: string): Promise<boolean> {
        const filePath = path.join(this.getUserDir(userId), filename);
        return fs.existsSync(filePath);
    }

    getPath(userId: string, filename: string): string {
        return path.join(this.baseDir, userId, filename);
    }
}
