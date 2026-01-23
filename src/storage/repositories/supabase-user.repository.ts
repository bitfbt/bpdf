import { Injectable } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { IUserRepository, UserRecord } from '../interfaces/user-repository.interface';
import { StorageConfig } from '../../config/storage.config';

@Injectable()
export class SupabaseUserRepository implements IUserRepository {
    private supabase: SupabaseClient;

    constructor() {
        this.supabase = createClient(
            StorageConfig.supabase.url,
            StorageConfig.supabase.serviceRoleKey
        );
        console.log('SupabaseUserRepository: Initialized');
    }

    async findById(userId: string): Promise<UserRecord | null> {
        const { data, error } = await this.supabase
            .from('users')
            .select('*')
            .eq('user_id', userId)
            .single();

        if (error || !data) return null;
        return this.mapToUserRecord(data);
    }

    async findByEmail(email: string): Promise<UserRecord | null> {
        const { data, error } = await this.supabase
            .from('users')
            .select('*')
            .eq('email', email)
            .single();

        if (error || !data) return null;
        return this.mapToUserRecord(data);
    }

    async create(userData: Partial<UserRecord>): Promise<UserRecord> {
        const now = new Date().toISOString();
        const record = {
            user_id: userData.userId,
            email: userData.email || '',
            name: userData.name || '',
            subscription_plan: userData.subscriptionPlan || null,
            subscription_expires_at: userData.subscriptionExpiresAt?.toISOString() || null,
            created_at: now,
            updated_at: now,
        };

        const { data, error } = await this.supabase
            .from('users')
            .insert(record)
            .select()
            .single();

        if (error) throw new Error(`Failed to create user: ${error.message}`);
        return this.mapToUserRecord(data);
    }

    async update(userId: string, updateData: Partial<UserRecord>): Promise<UserRecord | null> {
        const record: any = { updated_at: new Date().toISOString() };
        if (updateData.email) record.email = updateData.email;
        if (updateData.name) record.name = updateData.name;
        if (updateData.subscriptionPlan !== undefined) record.subscription_plan = updateData.subscriptionPlan;
        if (updateData.subscriptionExpiresAt !== undefined) {
            record.subscription_expires_at = updateData.subscriptionExpiresAt?.toISOString() || null;
        }

        const { data, error } = await this.supabase
            .from('users')
            .update(record)
            .eq('user_id', userId)
            .select()
            .single();

        if (error || !data) return null;
        return this.mapToUserRecord(data);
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

    private mapToUserRecord(data: any): UserRecord {
        return {
            userId: data.user_id,
            email: data.email,
            name: data.name,
            subscriptionPlan: data.subscription_plan,
            subscriptionExpiresAt: data.subscription_expires_at ? new Date(data.subscription_expires_at) : null,
            createdAt: new Date(data.created_at),
            updatedAt: new Date(data.updated_at),
        };
    }
}
