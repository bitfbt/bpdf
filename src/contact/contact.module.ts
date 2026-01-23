import { Module } from '@nestjs/common';
import { ContactController } from './contact.controller';
import { StorageModule } from '../storage/storage.module';

@Module({
    imports: [StorageModule],
    controllers: [ContactController],
})
export class ContactModule { }
