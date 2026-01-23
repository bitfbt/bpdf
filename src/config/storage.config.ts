// Storage Configuration
// Set STORAGE_MODE=aws or STORAGE_MODE=supabase in production

export interface StorageConfigType {
    mode: 'local' | 'aws' | 'supabase';
    local: {
        dataDir: string;
        uploadsDir: string;
    };
    aws: {
        region: string;
        s3Bucket: string;
        dbHost: string;
        dbPort: number;
        dbName: string;
        dbUser: string;
        dbPassword: string;
    };
    supabase: {
        url: string;
        anonKey: string;
        serviceRoleKey: string;
        bucket: string;
    };
}

export const StorageConfig: StorageConfigType = {
    mode: (process.env.STORAGE_MODE as 'local' | 'aws' | 'supabase') || 'local',

    // Local Mode (Default for Development)
    local: {
        dataDir: process.env.LOCAL_DATA_DIR || './data',
        uploadsDir: process.env.LOCAL_UPLOADS_DIR || './uploads',
    },

    // AWS Mode (Production)
    aws: {
        region: process.env.AWS_REGION || 'us-east-1',
        s3Bucket: process.env.S3_BUCKET || '',
        dbHost: process.env.DB_HOST || 'localhost',
        dbPort: parseInt(process.env.DB_PORT || '5432', 10),
        dbName: process.env.DB_NAME || 'beyond_pdf',
        dbUser: process.env.DB_USER || 'postgres',
        dbPassword: process.env.DB_PASSWORD || '',
    },

    // Supabase Mode (Alternative Production)
    supabase: {
        url: process.env.SUPABASE_URL || '',
        anonKey: process.env.SUPABASE_ANON_KEY || '',
        serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
        bucket: process.env.SUPABASE_BUCKET || 'pdfs',
    }
};

export const isLocalMode = () => StorageConfig.mode === 'local';
export const isAwsMode = () => StorageConfig.mode === 'aws';
export const isSupabaseMode = () => StorageConfig.mode === 'supabase';

