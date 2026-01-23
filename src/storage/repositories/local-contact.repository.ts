import { Injectable, Logger } from '@nestjs/common';
import { IContactRepository, ContactMessage } from '../interfaces/contact-repository.interface';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class LocalContactRepository implements IContactRepository {
    private readonly logger = new Logger(LocalContactRepository.name);
    private readonly dataDir = path.join(process.cwd(), 'data');
    private readonly filePath = path.join(this.dataDir, 'contact_messages.json');

    constructor() {
        this.ensureFileExists();
    }

    private ensureFileExists() {
        if (!fs.existsSync(this.dataDir)) {
            fs.mkdirSync(this.dataDir, { recursive: true });
        }
        if (!fs.existsSync(this.filePath)) {
            fs.writeFileSync(this.filePath, JSON.stringify([], null, 2));
        }
    }

    async save(message: ContactMessage): Promise<void> {
        try {
            const data = fs.readFileSync(this.filePath, 'utf-8');
            const messages: ContactMessage[] = JSON.parse(data);
            messages.push(message);
            fs.writeFileSync(this.filePath, JSON.stringify(messages, null, 2));
            this.logger.log(`Saved contact message from ${message.email} to local file`);
        } catch (error) {
            this.logger.error('Failed to save contact message', error);
            throw error;
        }
    }
}
