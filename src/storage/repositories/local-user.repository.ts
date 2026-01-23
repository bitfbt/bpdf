import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { IUserRepository, UserRecord } from '../interfaces/user-repository.interface';
import { StorageConfig } from '../../config/storage.config';

@Injectable()
export class LocalUserRepository implements IUserRepository {
    private dataFile: string;
    private users: Map<string, UserRecord> = new Map();

    constructor() {
        this.dataFile = path.join(StorageConfig.local.dataDir, 'users.json');
        this.loadData();
    }

    private loadData(): void {
        try {
            if (fs.existsSync(this.dataFile)) {
                const data = JSON.parse(fs.readFileSync(this.dataFile, 'utf-8'));
                for (const user of data) {
                    // Convert date strings back to Date objects
                    user.subscriptionExpiresAt = user.subscriptionExpiresAt ? new Date(user.subscriptionExpiresAt) : null;
                    user.createdAt = new Date(user.createdAt);
                    user.updatedAt = new Date(user.updatedAt);
                    this.users.set(user.userId, user);
                }
                console.log(`LocalUserRepository: Loaded ${this.users.size} users`);
            }
        } catch (e) {
            console.error('LocalUserRepository: Failed to load data', e);
        }
    }

    private saveData(): void {
        try {
            const dir = path.dirname(this.dataFile);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            const data = Array.from(this.users.values());
            fs.writeFileSync(this.dataFile, JSON.stringify(data, null, 2));
        } catch (e) {
            console.error('LocalUserRepository: Failed to save data', e);
        }
    }

    async findById(userId: string): Promise<UserRecord | null> {
        return this.users.get(userId) || null;
    }

    async findByEmail(email: string): Promise<UserRecord | null> {
        for (const user of this.users.values()) {
            if (user.email === email) return user;
        }
        return null;
    }

    async create(userData: Partial<UserRecord>): Promise<UserRecord> {
        const now = new Date();
        const user: UserRecord = {
            userId: userData.userId!,
            email: userData.email || '',
            name: userData.name || '',
            subscriptionPlan: userData.subscriptionPlan || null,
            subscriptionExpiresAt: userData.subscriptionExpiresAt || null,
            createdAt: now,
            updatedAt: now,
        };
        this.users.set(user.userId, user);
        this.saveData();
        return user;
    }

    async update(userId: string, data: Partial<UserRecord>): Promise<UserRecord | null> {
        const user = this.users.get(userId);
        if (!user) return null;

        const updated = { ...user, ...data, updatedAt: new Date() };
        this.users.set(userId, updated);
        this.saveData();
        return updated;
    }

    async updateSubscription(userId: string, plan: string, expiresAt: Date): Promise<UserRecord | null> {
        return this.update(userId, {
            subscriptionPlan: plan,
            subscriptionExpiresAt: expiresAt,
        });
    }

    async hasActiveSubscription(userId: string): Promise<boolean> {
        const user = await this.findById(userId);
        if (!user || !user.subscriptionPlan || !user.subscriptionExpiresAt) {
            return false;
        }
        return new Date() < user.subscriptionExpiresAt;
    }
}
