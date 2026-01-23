
export interface ContactMessage {
    id: string;
    name: string;
    email: string;
    subject?: string;
    message: string;
    createdAt: Date;
}

export const CONTACT_REPOSITORY = 'CONTACT_REPOSITORY';

export interface IContactRepository {
    save(message: ContactMessage): Promise<void>;
}
