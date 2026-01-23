import { Controller, Get, Post, Body, Req, UseGuards, HttpException, HttpStatus } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { SubscriptionService } from './subscription.service';

@Controller('api/subscription')
export class SubscriptionController {
    constructor(private readonly subscriptionService: SubscriptionService) { }

    @Get('plans')
    async getPlans() {
        return this.subscriptionService.getPlans();
    }

    @Get('status')
    async getStatus(@Req() req: any) {
        // Extract user from JWT token if present
        let userId = 'dev-user';
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
            try {
                const token = authHeader.split(' ')[1];
                const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
                userId = payload.sub || userId;
            } catch (e) {
                console.log('SubscriptionController: Token parse failed, using dev defaults');
            }
        }
        return this.subscriptionService.getSubscriptionStatus(userId);
    }

    // This endpoint would be called by Solidgate webhook in production
    // For development/testing, we allow manual activation
    // In local mode, auth is optional for testing
    @Post('activate')
    async activatePlan(@Req() req: any, @Body() body: { planId: string; userId?: string }) {
        // Try to get user from JWT auth header
        let userId = body.userId; // Allow passing userId directly for dev
        let email = 'dev@test.com';
        let name = 'Dev User';

        // Try to extract from Authorization header if present
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
            try {
                // In production with Supabase, the JWT would be verified
                // For local dev, we just extract the sub from payload
                const token = authHeader.split(' ')[1];
                const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
                userId = payload.sub || userId;
                email = payload.email || email;
                name = payload.name || name;
            } catch (e) {
                // Token parsing failed, use defaults
                console.log('SubscriptionController: Token parse failed, using dev defaults');
            }
        }

        // Default userId for local development
        if (!userId) {
            userId = 'dev-user-' + Date.now();
        }

        if (!body.planId) {
            throw new HttpException('planId is required', HttpStatus.BAD_REQUEST);
        }

        console.log(`SubscriptionController: Activating plan '${body.planId}' for user '${userId}'`);

        try {
            const user = await this.subscriptionService.activateSubscription(userId, body.planId, email, name);
            return {
                success: true,
                message: `Subscription activated: ${body.planId}`,
                expiresAt: user.subscriptionExpiresAt,
            };
        } catch (e) {
            throw new HttpException(e.message, HttpStatus.BAD_REQUEST);
        }
    }

    // Solidgate Webhook Handler (placeholder - requires signature verification)
    @Post('webhook/solidgate')
    async handleSolidgateWebhook(@Body() body: any) {
        // TODO: Verify Solidgate signature
        // TODO: Extract user ID and plan from webhook payload
        // TODO: Call activateSubscription
        console.log('SubscriptionController: Received Solidgate webhook', body);
        return { received: true };
    }
}
