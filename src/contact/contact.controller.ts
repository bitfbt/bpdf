import { Controller, Post, Body, Inject, BadRequestException } from '@nestjs/common';
import { IContactRepository, CONTACT_REPOSITORY, ContactMessage } from '../storage/interfaces/contact-repository.interface';
import { v4 as uuidv4 } from 'uuid';

@Controller('api/contact')
export class ContactController {
    constructor(
        @Inject(CONTACT_REPOSITORY) private contactRepository: IContactRepository
    ) { }

    @Post()
    async submitContactForm(@Body() body: any) {
        // Simple validation
        if (!body.name || !body.email || !body.message) {
            throw new BadRequestException('Name, email, and message are required');
        }

        const message: ContactMessage = {
            id: uuidv4(),
            name: body.name,
            email: body.email,
            subject: body.subject || 'No Subject',
            message: body.message,
            createdAt: new Date()
        };

        await this.contactRepository.save(message);

        return { success: true, message: 'Message received' };
    }
}
