import { Injectable } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { IFileStorage } from '../interfaces/file-storage.interface';
import { StorageConfig } from '../../config/storage.config';

@Injectable()
export class SupabaseFileStorage implements IFileStorage {
    private supabase: SupabaseClient;
    private bucket: string;

    constructor() {
        this.supabase = createClient(
            StorageConfig.supabase.url,
            StorageConfig.supabase.serviceRoleKey
        );
        this.bucket = StorageConfig.supabase.bucket;
        console.log(`SupabaseFileStorage: Initialized with bucket "${this.bucket}"`);
    }

    async save(userId: string, filename: string, buffer: Buffer): Promise<string> {
        const path = `${userId}/${filename}`;

        const { data, error } = await this.supabase.storage
            .from(this.bucket)
            .upload(path, buffer, {
                contentType: 'application/pdf',
                upsert: true, // Overwrite if exists
            });

        if (error) {
            console.error('SupabaseFileStorage: Upload error', error);
            throw new Error(`Failed to upload file: ${error.message}`);
        }

        console.log(`SupabaseFileStorage: Saved ${path}`);
        return path;
    }

    async get(userId: string, filename: string): Promise<Buffer> {
        const path = `${userId}/${filename}`;

        const { data, error } = await this.supabase.storage
            .from(this.bucket)
            .download(path);

        if (error || !data) {
            throw new Error(`File not found: ${path}`);
        }

        // Convert Blob to Buffer
        const arrayBuffer = await data.arrayBuffer();
        return Buffer.from(arrayBuffer);
    }

    async delete(userId: string, filename: string): Promise<void> {
        const path = `${userId}/${filename}`;

        const { error } = await this.supabase.storage
            .from(this.bucket)
            .remove([path]);

        if (error) {
            console.error('SupabaseFileStorage: Delete error', error);
        } else {
            console.log(`SupabaseFileStorage: Deleted ${path}`);
        }
    }

    async exists(userId: string, filename: string): Promise<boolean> {
        const path = `${userId}/${filename}`;

        const { data, error } = await this.supabase.storage
            .from(this.bucket)
            .list(userId, { search: filename });

        if (error) return false;
        return data.some(file => file.name === filename);
    }

    getPath(userId: string, filename: string): string {
        return `${this.bucket}/${userId}/${filename}`;
    }

    // Get public URL (if bucket is public) or signed URL
    async getSignedUrl(userId: string, filename: string, expiresIn: number = 3600): Promise<string> {
        const path = `${userId}/${filename}`;

        const { data, error } = await this.supabase.storage
            .from(this.bucket)
            .createSignedUrl(path, expiresIn);

        if (error || !data) {
            throw new Error('Failed to generate signed URL');
        }

        return data.signedUrl;
    }
}
