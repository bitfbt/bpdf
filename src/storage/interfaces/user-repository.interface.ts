// User Record Interface
export interface UserRecord {
    userId: string;           // Auth0 user ID (sub)
    email: string;
    name: string;
    subscriptionPlan: string | null;  // 'day' | 'week' | 'month' | null
    subscriptionExpiresAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
}

// User Repository Interface - Abstraction for user data storage
export interface IUserRepository {
    findById(userId: string): Promise<UserRecord | null>;
    findByEmail(email: string): Promise<UserRecord | null>;
    create(user: Partial<UserRecord>): Promise<UserRecord>;
    update(userId: string, data: Partial<UserRecord>): Promise<UserRecord | null>;
    updateSubscription(userId: string, plan: string, expiresAt: Date): Promise<UserRecord | null>;
    hasActiveSubscription(userId: string): Promise<boolean>;
}

export const USER_REPOSITORY = 'USER_REPOSITORY';
