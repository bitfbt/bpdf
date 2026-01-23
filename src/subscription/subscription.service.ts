import { Injectable, Inject } from '@nestjs/common';
import { USER_REPOSITORY, IUserRepository, UserRecord } from '../storage/interfaces/user-repository.interface';

export const SUBSCRIPTION_PLANS = {
    // Old plans (keeping for backward compatibility or reference)
    day: { name: 'Day Pass', durationDays: 1, price: 1.50, priceDisplay: '$1.50' },
    week: { name: 'Week Pass', durationDays: 7, price: 5.00, priceDisplay: '$5.00' },
    month: { name: 'Month Pass', durationDays: 30, price: 12.00, priceDisplay: '$12.00' },
    // New plans (User Request)
    free: { name: 'Beyond PDF Editor', durationDays: 9999, price: 0, priceDisplay: 'Free' },
    pro_monthly: { name: 'AI Feature (PRO Subscription)', durationDays: 30, price: 10.00, priceDisplay: '$10.00' },
};

@Injectable()
export class SubscriptionService {
    constructor(
        @Inject(USER_REPOSITORY) private readonly userRepository: IUserRepository,
    ) { }

    async getPlans() {
        return Object.entries(SUBSCRIPTION_PLANS).map(([key, plan]) => ({
            id: key,
            ...plan,
        }));
    }

    async getSubscriptionStatus(userId: string): Promise<{
        hasActiveSubscription: boolean;
        plan: string | null;
        expiresAt: Date | null;
    }> {
        const user = await this.userRepository.findById(userId);
        if (!user) {
            return { hasActiveSubscription: false, plan: null, expiresAt: null };
        }

        const isActive = await this.userRepository.hasActiveSubscription(userId);
        return {
            hasActiveSubscription: isActive,
            plan: user.subscriptionPlan,
            expiresAt: user.subscriptionExpiresAt,
        };
    }

    async activateSubscription(userId: string, planId: string, email: string, name: string): Promise<UserRecord> {
        console.log(`SubscriptionService: activating ${planId}. Available plans:`, Object.keys(SUBSCRIPTION_PLANS));
        const plan = SUBSCRIPTION_PLANS[planId];
        if (!plan) {
            console.error(`SubscriptionService: Plan ${planId} not found!`);
            throw new Error(`Invalid plan: ${planId}`);
        }

        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + plan.durationDays);

        // Find or create user
        let user = await this.userRepository.findById(userId);
        if (!user) {
            user = await this.userRepository.create({
                userId,
                email,
                name,
                subscriptionPlan: planId,
                subscriptionExpiresAt: expiresAt,
            });
        } else {
            user = await this.userRepository.updateSubscription(userId, planId, expiresAt);
        }

        console.log(`SubscriptionService: Activated ${planId} for ${userId}, expires ${expiresAt}`);
        return user!;
    }

    async hasAccess(userId: string): Promise<boolean> {
        return this.userRepository.hasActiveSubscription(userId);
    }
}
