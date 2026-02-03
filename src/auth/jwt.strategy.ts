import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, ExtractJwt } from 'passport-jwt';
import { createClient } from '@supabase/supabase-js';
import { StorageConfig, isSupabaseMode, isLocalMode } from '../config/storage.config';

// JWT Strategy - supports both Supabase and local development

const jwksRsa = require('jwks-rsa');

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    private supabase;

    constructor() {
        const isLocal = isLocalMode();
        // Cognito Configuration
        const cognitoAuthority = `https://cognito-idp.${process.env.AWS_REGION}.amazonaws.com/${process.env.COGNITO_USER_POOL_ID}`;

        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: isLocal,
            // If Local: use dummy secret.
            // If Cloud (Cognito): use JWKS (dynamic keys from AWS)
            secretOrKeyProvider: isLocal ? undefined : jwksRsa.passportJwtSecret({
                cache: true,
                rateLimit: true,
                jwksRequestsPerMinute: 5,
                jwksUri: `${cognitoAuthority}/.well-known/jwks.json`,
            }),
            secretOrKey: isLocal ? 'local-dev-secret-key-not-for-production' : undefined,
            algorithms: ['RS256'], // Cognito uses RS256
            issuer: isLocal ? undefined : cognitoAuthority,
        });

        console.log(`JwtStrategy: Initialized (mode: ${isLocal ? 'LOCAL' : 'COGNITO'})`);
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
