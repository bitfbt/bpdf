// Subscription Service for Frontend
// Handles plan selection and subscription status checks

import { authService } from '../core/auth-service.js';

export class SubscriptionService {
    constructor() {
        this.plans = [];
        this.currentStatus = null;
    }

    async fetchPlans() {
        try {
            const response = await fetch('/api/subscription/plans');
            this.plans = await response.json();
            return this.plans;
        } catch (e) {
            console.error('SubscriptionService: Failed to fetch plans', e);
            return [];
        }
    }

    async checkStatus() {
        if (!authService.isAuthenticated) {
            return { hasActiveSubscription: false };
        }

        try {
            const token = await authService.getToken();
            const response = await fetch('/api/subscription/status', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            this.currentStatus = await response.json();
            return this.currentStatus;
        } catch (e) {
            console.error('SubscriptionService: Failed to check status', e);
            return { hasActiveSubscription: false };
        }
    }

    async hasAccess() {
        const status = await this.checkStatus();
        return status.hasActiveSubscription;
    }

    // For development/testing - directly activate a plan
    async activatePlan(planId) {
        const token = await authService.getToken();
        const response = await fetch('/api/subscription/activate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ planId })
        });

        if (response.ok) {
            const result = await response.json();
            console.log('SubscriptionService: Plan activated', result);
            return result;
        } else {
            const error = await response.json();
            throw new Error(error.message || 'Failed to activate plan');
        }
    }

    // Show plan selection modal
    async showPlanModal() {
        return new Promise(async (resolve) => {
            // Hardcoded plans as per user request
            const plans = [
                { id: 'free', name: 'Basic PDF Editor', priceDisplay: 'Free', description: 'Standard editing features' },
                { id: 'pro_monthly', name: 'AI Feature (PRO Subscription)', priceDisplay: '$10/month', description: 'Advanced AI capabilities' }
            ];
            console.log('SubscriptionService: Using hardcoded plans', plans);

            // Create modal
            const modal = document.createElement('div');
            modal.className = 'subscription-modal-overlay';
            modal.innerHTML = `
                <div class="subscription-modal">
                    <h2>Choose Your Plan</h2>
                    <p>Select a subscription to download your edited PDF</p>
                    <div class="subscription-plans">
                        ${plans.map(plan => `
                            <div class="subscription-plan" data-plan-id="${plan.id}">
                                <h3>${plan.name}</h3>
                                <div class="plan-price">${plan.priceDisplay}</div>
                                <div class="plan-duration">${plan.description}</div>
                                <button class="btn btn-primary select-plan-btn" data-plan-id="${plan.id}">Select</button>
                            </div>
                        `).join('')}
                    </div>
                    <button class="btn btn-secondary close-modal-btn">Cancel</button>
                </div>
            `;

            // Add styles
            const style = document.createElement('style');
            style.textContent = `
                .subscription-modal-overlay {
                    position: fixed;
                    top: 0;
                    left: 0;
                    right: 0;
                    bottom: 0;
                    background: rgba(0,0,0,0.7);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    z-index: 10000;
                }
                .subscription-modal {
                    background: white;
                    padding: 30px;
                    border-radius: 12px;
                    max-width: 600px;
                    text-align: center;
                }
                .subscription-modal h2 {
                    margin-bottom: 10px;
                    color: #333;
                }
                .subscription-plans {
                    display: flex;
                    gap: 20px;
                    margin: 20px 0;
                    justify-content: center;
                }
                .subscription-plan {
                    border: 2px solid #ddd;
                    border-radius: 8px;
                    padding: 20px;
                    min-width: 150px;
                    transition: border-color 0.2s;
                }
                .subscription-plan:hover {
                    border-color: #007bff;
                }
                .subscription-plan h3 {
                    margin: 0 0 10px 0;
                    color: #333;
                }
                .plan-price {
                    font-size: 24px;
                    font-weight: bold;
                    color: #007bff;
                }
                .plan-duration {
                    color: #666;
                    margin: 5px 0 15px 0;
                }
                .select-plan-btn {
                    width: 100%;
                }
                .close-modal-btn {
                    margin-top: 10px;
                }
            `;
            document.head.appendChild(style);
            document.body.appendChild(modal);

            // Event handlers
            modal.querySelectorAll('.select-plan-btn').forEach(btn => {
                btn.addEventListener('click', async (e) => {
                    const planId = e.target.dataset.planId;
                    try {
                        if (planId === 'free') {
                            // Free plan - activate API to persist choice
                            await this.activatePlan('free');
                            modal.remove();
                            style.remove();
                            resolve(true);
                        } else {
                            // Pro plan - activate/pay
                            await this.activatePlan(planId);
                            modal.remove();
                            style.remove();
                            resolve(true);
                        }
                    } catch (err) {
                        alert('Payment failed: ' + err.message);
                    }
                });
            });

            modal.querySelector('.close-modal-btn').addEventListener('click', () => {
                modal.remove();
                style.remove();
                resolve(false);
            });
        });
    }
}

export const subscriptionService = new SubscriptionService();
