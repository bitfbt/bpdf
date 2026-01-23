import { Module } from '@nestjs/common';
import { StorageConfig, isLocalMode, isSupabaseMode } from '../config/storage.config';
import { USER_REPOSITORY } from './interfaces/user-repository.interface';
import { FILE_STORAGE } from './interfaces/file-storage.interface';
import { LocalUserRepository } from './repositories/local-user.repository';
import { PostgresUserRepository } from './repositories/postgres-user.repository';
import { SupabaseUserRepository } from './repositories/supabase-user.repository';
import { LocalFileStorage } from './file/local-file.storage';
import { S3FileStorage } from './file/s3-file.storage';
import { SupabaseFileStorage } from './file/supabase-file.storage';
import { CONTACT_REPOSITORY } from './interfaces/contact-repository.interface';
import { LocalContactRepository } from './repositories/local-contact.repository';
import { SupabaseContactRepository } from './repositories/supabase-contact.repository';

@Module({
    providers: [
        {
            provide: USER_REPOSITORY,
            useFactory: () => {
                console.log(`StorageModule: Using ${StorageConfig.mode} mode for UserRepository`);
                if (isLocalMode()) {
                    return new LocalUserRepository();
                }
                if (isSupabaseMode()) {
                    return new SupabaseUserRepository();
                }
                return new PostgresUserRepository();
            },
        },
        {
            provide: FILE_STORAGE,
            useFactory: () => {
                console.log(`StorageModule: Using ${StorageConfig.mode} mode for FileStorage`);
                if (isLocalMode()) {
                    return new LocalFileStorage();
                }
                if (isSupabaseMode()) {
                    return new SupabaseFileStorage();
                }
                return new S3FileStorage();
            },
        },
        {
            provide: CONTACT_REPOSITORY,
            useFactory: () => {
                if (isLocalMode()) {
                    return new LocalContactRepository();
                }
                // Production uses Supabase
                return new SupabaseContactRepository();
            },
        }
    ],
    exports: [USER_REPOSITORY, FILE_STORAGE, CONTACT_REPOSITORY],
})
export class StorageModule { }

