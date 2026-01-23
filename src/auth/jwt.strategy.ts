import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, ExtractJwt } from 'passport-jwt';
import { createClient } from '@supabase/supabase-js';
import { StorageConfig, isSupabaseMode, isLocalMode } from '../config/storage.config';

// JWT Strategy - supports both Supabase and local development

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    private supabase;

    constructor() {
        // For local mode, use a dummy secret (auth not enforced in dev)
        // For Supabase mode, use the actual JWT secret
        const jwtSecret = isLocalMode()
            ? 'local-dev-secret-key-not-for-production'
            : (process.env.SUPABASE_JWT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'fallback');

        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: isLocalMode(), // Ignore expiration in local dev
            secretOrKey: jwtSecret,
            algorithms: ['HS256'],
        });

        if (isSupabaseMode()) {
            const supabaseUrl = process.env.SUPABASE_URL || StorageConfig.supabase.url;
            this.supabase = createClient(
                supabaseUrl,
                process.env.SUPABASE_SERVICE_ROLE_KEY || StorageConfig.supabase.serviceRoleKey
            );
        }

        console.log(`JwtStrategy: Initialized (mode: ${StorageConfig.mode})`);
    }

    async validate(payload: any) {
        // Supabase JWT payload structure:
        // {
        //   sub: "user-uuid",
        //   email: "user@example.com",
        //   role: "authenticated",
        //   aud: "authenticated",
        //   ...
        // }

        if (!payload.sub) {
            throw new UnauthorizedException('Invalid token: missing sub');
        }

        // Return user object that will be attached to request
        return {
            sub: payload.sub,          // User ID
            email: payload.email,
            role: payload.role,
            aud: payload.aud,
        };
    }
}
