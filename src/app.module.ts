import { Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { UploadModule } from './upload/upload.module';
import { LoggerModule } from './logger/logger.module';
import { AuthModule } from './auth/auth.module';
import { PdfModule } from './pdf/pdf.module';
import { StorageModule } from './storage/storage.module';
import { SubscriptionModule } from './subscription/subscription.module';
import { MergeModule } from './merge/merge.module';
import { SignatureModule } from './signature/signature.module';
import { ContactModule } from './contact/contact.module';

@Module({
    imports: [
        ServeStaticModule.forRoot({
            rootPath: join(process.cwd(), 'uploads'),
            serveRoot: '/uploads',
        }),
        ServeStaticModule.forRoot({
            rootPath: join(__dirname, '..', 'public'),
        }),
        UploadModule,
        LoggerModule,
        AuthModule,
        PdfModule,
        StorageModule,
        SubscriptionModule,
        MergeModule,
        SignatureModule,
        ContactModule,
    ],
    controllers: [],
    providers: [],
})
export class AppModule { }
