// Supabase Auth Service for Frontend
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// Get config from meta tags or use defaults
const supabaseUrl = document.querySelector('meta[name="supabase-url"]')?.content
    || 'https://kwdlmqlkeifpiohqydqp.supabase.co';
const supabaseAnonKey = document.querySelector('meta[name="supabase-anon-key"]')?.content
    || '';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

export class AuthService {
    constructor() {
        this.isAuthenticated = false;
        this.user = null;
        this.session = null;
    }

    async init() {
        try {
            const { data: { session }, error } = await supabase.auth.getSession();

            if (error) {
                console.error('Supabase Auth Error:', error);
                return;
            }

            if (session) {
                this.session = session;
                this.user = session.user;
                this.isAuthenticated = true;
                console.log('Supabase Auth: Authenticated as', this.user.email);
            } else {
                console.log('Supabase Auth: Not authenticated');
            }

            // Listen for auth changes
            supabase.auth.onAuthStateChange((event, session) => {
                console.log('Supabase Auth Event:', event);
                if (session) {
                    this.session = session;
                    this.user = session.user;
                    this.isAuthenticated = true;
                    this.hideLoginModal();
                } else {
                    this.session = null;
                    this.user = null;
                    this.isAuthenticated = false;
                }
                this.updateUI();
            });

            this.updateUI();
            this.setupModalHandlers();
        } catch (e) {
            console.error('Supabase Auth Init Error:', e);
        }
    }

    setupModalHandlers() {
        // Close modal
        document.getElementById('closeLoginModal')?.addEventListener('click', () => this.hideLoginModal());
        document.getElementById('loginModal')?.addEventListener('click', (e) => {
            if (e.target.id === 'loginModal') this.hideLoginModal();
        });

        // Google OAuth
        document.getElementById('googleLoginBtn')?.addEventListener('click', () => this.loginWithGoogle());

        // Email/Password Login
        document.getElementById('emailLoginForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('loginEmail').value;
            const password = document.getElementById('loginPassword').value;
            await this.loginWithEmail(email, password);
        });

        // Email/Password Signup
        document.getElementById('emailSignupForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('signupEmail').value;
            const password = document.getElementById('signupPassword').value;
            await this.signup(email, password);
        });

        // Toggle between login/signup
        document.getElementById('showSignupLink')?.addEventListener('click', (e) => {
            e.preventDefault();
            document.getElementById('emailLoginForm').classList.add('hidden');
            document.getElementById('emailSignupForm').classList.remove('hidden');
        });
        document.getElementById('showLoginLink')?.addEventListener('click', (e) => {
            e.preventDefault();
            document.getElementById('emailSignupForm').classList.add('hidden');
            document.getElementById('emailLoginForm').classList.remove('hidden');
        });
    }

    showLoginModal() {
        document.getElementById('loginModal')?.classList.remove('hidden');
    }

    hideLoginModal() {
        document.getElementById('loginModal')?.classList.add('hidden');
    }

    showMessage(text, isError = false) {
        const msg = document.getElementById('authMessage');
        if (msg) {
            msg.textContent = text;
            msg.style.display = 'block';
            msg.style.background = isError ? '#fee' : '#efe';
            msg.style.color = isError ? '#c00' : '#060';
        }
    }

    async loginWithGoogle() {
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: window.location.origin }
        });
        if (error) this.showMessage(error.message, true);
    }

    async loginWithEmail(email, password) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
            this.showMessage(error.message, true);
        } else {
            this.session = data.session;
            this.user = data.user;
            this.isAuthenticated = true;
            this.updateUI();
            this.hideLoginModal();
        }
    }

    async signup(email, password) {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) {
            this.showMessage(error.message, true);
        } else {
            this.showMessage('Check your email to confirm your account!', false);
        }
    }

    // For compatibility - show modal instead of redirect
    async login() {
        this.showLoginModal();
    }

    async loginPopup() {
        this.showLoginModal();
    }

    async logout() {
        try {
            const { error } = await supabase.auth.signOut();
            // Ignore 'Auth session missing' error as we are logging out anyway
            if (error && !error.message.includes('Auth session missing')) {
                console.error('Logout error:', error);
            }
        } catch (e) {
            // Check if error message contains "Auth session missing"
            if (!String(e).includes('Auth session missing')) {
                console.warn('Logout exception:', e);
            }
        } finally {
            this.session = null;
            this.user = null;
            this.isAuthenticated = false;
            this.updateUI();

            // Redirect to home if on a protected page
            if (window.location.pathname.includes('/settings') ||
                window.location.pathname.includes('/edit')) {
                window.location.href = '/';
            }
        }
    }

    updateUI() {
        const loginBtn = document.getElementById('loginBtn');
        const logoutBtn = document.getElementById('logoutBtn');
        const accountLink = document.getElementById('accountLink');
        const profileDisplay = document.getElementById('userProfileDisplay'); // Keep for backward compatibility if any

        if (this.isAuthenticated) {
            if (loginBtn) loginBtn.classList.add('hidden');
            if (logoutBtn) logoutBtn.classList.remove('hidden');

            if (accountLink) {
                accountLink.classList.remove('hidden');
            }
            // Fallback for pages that might still use the span
            if (profileDisplay) {
                profileDisplay.classList.remove('hidden');
                profileDisplay.innerText = this.user?.email || 'User';
            }
        } else {
            if (loginBtn) loginBtn.classList.remove('hidden');
            if (logoutBtn) logoutBtn.classList.add('hidden');
            if (accountLink) accountLink.classList.add('hidden');
            if (profileDisplay) profileDisplay.classList.add('hidden');
        }
    }

    async getToken() {
        if (!this.session) return null;
        return this.session.access_token;
    }

    getUserId() {
        return this.user?.id || null;
    }
}

export const authService = new AuthService();
export { supabase };
