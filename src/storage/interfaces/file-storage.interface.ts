// File Storage Interface - Abstraction for file storage (local FS or S3)
export interface IFileStorage {
    /**
     * Save a file
     * @returns The storage path/key of the saved file
     */
    save(userId: string, filename: string, buffer: Buffer): Promise<string>;

    /**
     * Get a file
     * @returns The file buffer
     */
    get(userId: string, filename: string): Promise<Buffer>;

    /**
     * Delete a file
     */
    delete(userId: string, filename: string): Promise<void>;

    /**
     * Check if file exists
     */
    exists(userId: string, filename: string): Promise<boolean>;

    /**
     * Get the full path/URL of a file
     */
    getPath(userId: string, filename: string): string;
}

export const FILE_STORAGE = 'FILE_STORAGE';
