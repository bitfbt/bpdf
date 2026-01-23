import { Injectable, Logger } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { IContactRepository, ContactMessage } from '../interfaces/contact-repository.interface';
import { StorageConfig } from '../../config/storage.config';

@Injectable()
export class SupabaseContactRepository implements IContactRepository {
    private readonly logger = new Logger(SupabaseContactRepository.name);
    private supabase: SupabaseClient;

    constructor() {
        this.supabase = createClient(
            StorageConfig.supabase.url,
            StorageConfig.supabase.serviceRoleKey
        );
        this.logger.log('SupabaseContactRepository: Initialized');
    }

    async save(message: ContactMessage): Promise<void> {
        try {
            const { error } = await this.supabase
                .from('contact_messages')
                .insert({
                    id: message.id, // Use UUID from frontend/controller
                    name: message.name,
                    email: message.email,
                    subject: message.subject,
                    message: message.message,
                    created_at: message.createdAt.toISOString()
                });

            if (error) {
                throw new Error(`Supabase Insert Error: ${error.message}`);
            }

            this.logger.log(`Saved contact message ${message.id} to Supabase`);
        } catch (error) {
            this.logger.error('Failed to save contact message to Supabase', error);
            throw error;
        }
    }
}
