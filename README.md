# Beyond PDF - PDF Editor Application

A secure, subscription-based PDF editor built with **NestJS**, **Auth0**, and configurable storage (Local/AWS).

---

## 🏗️ Architecture Overview

```
┌─────────────────┐      ┌─────────────────┐      ┌─────────────────┐
│   Frontend      │      │   NestJS API    │      │   Storage       │
│   (Static)      │◄────►│   (Backend)     │◄────►│   (DB + Files)  │
└─────────────────┘      └─────────────────┘      └─────────────────┘
        │                        │                        │
        │                        │                        │
   ┌────▼────┐              ┌────▼────┐              ┌────▼────┐
   │ Auth0   │              │Solidgate│              │ S3/FS   │
   │ (Auth)  │              │(Payment)│              │ + PG/JSON│
   └─────────┘              └─────────┘              └──────────┘
```

### Components

| Component | Technology | Purpose |
|-----------|------------|---------|
| Frontend | HTML/JS/CSS | PDF viewer & editor UI |
| Backend | NestJS | API, PDF generation, auth |
| Authentication | Auth0 SPA | User login/signup |
| Payments | Solidgate | Subscription billing |
| Metadata DB | PostgreSQL / JSON | User records, subscriptions |
| File Storage | S3 / Local FS | PDF files |

---

## ⚙️ Configuration

### Environment Variables

Create a `.env` file in the project root:

```env
# ============================================
# STORAGE MODE
# ============================================
STORAGE_MODE=local              # 'local' for dev, 'aws' for production

# ============================================
# LOCAL MODE (Development)
# ============================================
LOCAL_DATA_DIR=./data           # JSON metadata storage
LOCAL_UPLOADS_DIR=./uploads     # Local file storage

# ============================================
# AWS MODE (Production)
# ============================================
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=AKIA...
AWS_SECRET_ACCESS_KEY=...

# S3 Configuration
S3_BUCKET=beyond-pdf-files

# PostgreSQL Configuration
DB_HOST=your-rds-endpoint.amazonaws.com
DB_PORT=5432
DB_NAME=beyond_pdf
DB_USER=postgres
DB_PASSWORD=your-secure-password

# ============================================
# AUTH0 CONFIGURATION
# ============================================
AUTH0_DOMAIN=dev-xxxxx.us.auth0.com
AUTH0_CLIENT_ID=your-client-id
AUTH0_AUDIENCE=https://dev-xxxxx.us.auth0.com/api/v2/

# ============================================
# SOLIDGATE (Payments)
# ============================================
SOLIDGATE_MERCHANT_ID=your-merchant-id
SOLIDGATE_SECRET_KEY=your-secret-key
SOLIDGATE_WEBHOOK_SECRET=your-webhook-secret
```

---

## 🗄️ Database Configuration

### PostgreSQL Schema

```sql
-- Create the users table
CREATE TABLE users (
    user_id VARCHAR(255) PRIMARY KEY,  -- Auth0 sub (e.g., auth0|123456)
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(255),
    subscription_plan VARCHAR(50),      -- 'day', 'week', 'month', or NULL
    subscription_expires_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Index for faster lookups
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_subscription ON users(subscription_plan, subscription_expires_at);

-- Optional: Subscription history for auditing
CREATE TABLE subscription_history (
    id SERIAL PRIMARY KEY,
    user_id VARCHAR(255) REFERENCES users(user_id),
    plan VARCHAR(50) NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    payment_id VARCHAR(255),           -- Solidgate payment reference
    created_at TIMESTAMP DEFAULT NOW()
);
```

### AWS RDS Setup

1. **Create RDS Instance:**
   ```bash
   aws rds create-db-instance \
     --db-instance-identifier beyond-pdf-db \
     --db-instance-class db.t3.micro \
     --engine postgres \
     --engine-version 15.4 \
     --master-username postgres \
     --master-user-password YOUR_PASSWORD \
     --allocated-storage 20 \
     --vpc-security-group-ids sg-xxxxxxxx \
     --publicly-accessible
   ```

2. **Enable SSL connections** (recommended for production)

3. **Connection String:**
   ```
   postgresql://postgres:PASSWORD@your-rds-endpoint.amazonaws.com:5432/beyond_pdf?sslmode=require
   ```

---

## 📦 S3 Configuration

### Bucket Setup

```bash
# Create bucket
aws s3 mb s3://beyond-pdf-files --region us-east-1

# Enable versioning (optional, for recovery)
aws s3api put-bucket-versioning \
  --bucket beyond-pdf-files \
  --versioning-configuration Status=Enabled
```

### Bucket Policy

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowAppAccess",
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::YOUR_ACCOUNT_ID:role/beyond-pdf-app-role"
      },
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject"
      ],
      "Resource": "arn:aws:s3:::beyond-pdf-files/*"
    }
  ]
}
```

### CORS Configuration (for direct uploads)

```json
[
  {
    "AllowedHeaders": ["*"],
    "AllowedMethods": ["GET", "PUT", "POST"],
    "AllowedOrigins": ["https://your-domain.com"],
    "ExposeHeaders": ["ETag"]
  }
]
```

### File Structure in S3

```
s3://beyond-pdf-files/
├── pdfs/
│   ├── {user_id}/
│   │   ├── original_{filename}.pdf
│   │   └── edited_{filename}.pdf
│   └── ...
└── temp/
    └── (temporary processing files)
```

---

## 💳 Solidgate Payment Integration

### Subscription Plans

| Plan ID | Name | Price | Duration |
|---------|------|-------|----------|
| `day` | Day Pass | $1.50 | 1 day |
| `week` | Week Pass | $5.00 | 7 days |
| `month` | Month Pass | $12.00 | 30 days |

### Webhook Setup

1. **Configure Webhook URL** in Solidgate Dashboard:
   ```
   https://your-domain.com/api/subscription/webhook/solidgate
   ```

2. **Verify Webhook Signature** in your backend (implemented in `subscription.controller.ts`)

---

## 🚀 AWS Deployment

### Option 1: EC2 Deployment

```bash
# 1. Launch EC2 instance (Amazon Linux 2)
# 2. Install Node.js
curl -fsSL https://rpm.nodesource.com/setup_18.x | sudo bash -
sudo yum install -y nodejs

# 3. Clone and build
git clone https://github.com/your-repo/beyond-pdf.git
cd beyond-pdf
npm install
npm run build

# 4. Set environment variables
cp .env.example .env
# Edit .env with production values

# 5. Run with PM2
npm install -g pm2
pm2 start dist/main.js --name beyond-pdf
pm2 save
pm2 startup
```

### Option 2: AWS ECS (Docker)

**Dockerfile:**
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY dist ./dist
COPY public ./public
EXPOSE 3001
CMD ["node", "dist/main.js"]
```

**Deploy:**
```bash
# Build and push to ECR
aws ecr get-login-password | docker login --username AWS --password-stdin YOUR_ECR_URL
docker build -t beyond-pdf .
docker tag beyond-pdf:latest YOUR_ECR_URL/beyond-pdf:latest
docker push YOUR_ECR_URL/beyond-pdf:latest

# Create ECS service via AWS Console or CLI
```

### Option 3: AWS Lambda + API Gateway (Serverless)

Use `@vendia/serverless-express` to wrap NestJS:

```bash
npm install @vendia/serverless-express
```

---

## 🔒 Security Checklist

- [ ] **HTTPS** enabled (use ACM + ALB or CloudFront)
- [ ] **Environment variables** stored in AWS Secrets Manager
- [ ] **RDS** in private subnet with security groups
- [ ] **S3** bucket not publicly accessible
- [ ] **Auth0** production tenant configured
- [ ] **Solidgate** live API keys (not test)
- [ ] **Rate limiting** enabled on API endpoints
- [ ] **CORS** restricted to your domain only

---

## 📋 Deployment Checklist

### Pre-Deployment

1. ✅ Create RDS PostgreSQL instance
2. ✅ Create S3 bucket with proper policies
3. ✅ Configure Auth0 production application
4. ✅ Set up Solidgate merchant account
5. ✅ Prepare `.env` with all production values

### Deployment Steps

1. ✅ Build application: `npm run build`
2. ✅ Deploy to EC2/ECS/Lambda
3. ✅ Set environment variables
4. ✅ Run database migrations
5. ✅ Configure load balancer + SSL
6. ✅ Update Auth0 callback URLs
7. ✅ Configure Solidgate webhooks
8. ✅ Test end-to-end flow

### Post-Deployment

1. ✅ Monitor logs (CloudWatch)
2. ✅ Set up alerts for errors
3. ✅ Enable auto-scaling (if ECS)
4. ✅ Schedule database backups

---

## 🌐 Vercel Deployment (Alternative)

Vercel provides a simpler deployment for the frontend and can run NestJS as serverless functions.

### Setup

1. **Install Vercel CLI:**
   ```bash
   npm install -g vercel
   ```

2. **Create `vercel.json`:**
   ```json
   {
     "version": 2,
     "builds": [
       {
         "src": "dist/main.js",
         "use": "@vercel/node"
       },
       {
         "src": "public/**",
         "use": "@vercel/static"
       }
     ],
     "routes": [
       { "src": "/api/(.*)", "dest": "dist/main.js" },
       { "src": "/upload", "dest": "dist/main.js" },
       { "src": "/(.*)", "dest": "public/$1" }
     ]
   }
   ```

3. **Deploy:**
   ```bash
   npm run build
   vercel --prod
   ```

4. **Environment Variables:**
   Set in Vercel Dashboard → Project Settings → Environment Variables:
   - `STORAGE_MODE=aws`
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`
   - All other env vars

### Vercel Limitations

| Feature | Vercel Support |
|---------|---------------|
| Serverless Functions | ✅ (10s timeout on hobby, 60s on Pro) |
| Large file uploads | ⚠️ (4.5MB limit on serverless, use presigned URLs) |
| WebSockets | ❌ (use polling or external service) |
| Background jobs | ❌ (use external queue like Upstash) |

---

## 🟢 Supabase (Auth + Storage + Database)

Supabase provides a complete backend alternative with PostgreSQL, Auth, and S3-compatible storage.

### Environment Variables (Supabase Mode)

```env
# ============================================
# SUPABASE CONFIGURATION
# ============================================
STORAGE_MODE=supabase

SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR...  # Server-side only

# Storage bucket name
SUPABASE_BUCKET=pdfs
```

### Database Setup (Supabase)

1. **Go to Supabase Dashboard → SQL Editor**
2. **Run the schema:**

```sql
-- Enable Row Level Security
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Create the users table
CREATE TABLE users (
    user_id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT,
    subscription_plan TEXT,
    subscription_expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS Policy: Users can only read their own data
CREATE POLICY "Users can read own data" ON users
    FOR SELECT USING (auth.uid()::text = user_id);

-- RLS Policy: Service role can do everything
CREATE POLICY "Service role full access" ON users
    FOR ALL USING (auth.role() = 'service_role');

-- Subscription history
CREATE TABLE subscription_history (
    id SERIAL PRIMARY KEY,
    user_id TEXT REFERENCES users(user_id),
    plan TEXT NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    payment_id TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE subscription_history ENABLE ROW LEVEL SECURITY;

-- Contact Messages (Feedback Form)
CREATE TABLE contact_messages (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    subject TEXT,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE contact_messages ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Allow public/anonymous inserts for contact form
CREATE POLICY "Allow anonymous inserts" ON contact_messages
    FOR INSERT TO anon
    WITH CHECK (true);
```

### Storage Setup (Supabase)

1. **Create bucket** in Dashboard → Storage:
   - Name: `pdfs`
   - Public: No

2. **Storage Policy (for authenticated uploads):**
   ```sql
   -- Users can upload to their own folder
   CREATE POLICY "Users can upload own files" ON storage.objects
       FOR INSERT WITH CHECK (
           bucket_id = 'pdfs' AND
           auth.uid()::text = (storage.foldername(name))[1]
       );

   -- Users can read their own files
   CREATE POLICY "Users can read own files" ON storage.objects
       FOR SELECT USING (
           bucket_id = 'pdfs' AND
           auth.uid()::text = (storage.foldername(name))[1]
       );
   ```

### Supabase Auth Integration

Replace Auth0 with Supabase Auth:

1. **Frontend (`auth-service.js`):**
   ```javascript
   import { createClient } from '@supabase/supabase-js';

   const supabase = createClient(
       import.meta.env.VITE_SUPABASE_URL,
       import.meta.env.VITE_SUPABASE_ANON_KEY
   );

   // Login
   await supabase.auth.signInWithOAuth({ provider: 'google' });

   // Get session
   const { data: { session } } = await supabase.auth.getSession();

   // Use session.access_token for API calls
   ```

2. **Backend Supabase Repository:**
   ```typescript
   // src/storage/repositories/supabase-user.repository.ts
   import { createClient } from '@supabase/supabase-js';

   const supabase = createClient(
       process.env.SUPABASE_URL,
       process.env.SUPABASE_SERVICE_ROLE_KEY
   );

   async findById(userId: string) {
       const { data, error } = await supabase
           .from('users')
           .select('*')
           .eq('user_id', userId)
           .single();
       return data;
   }
   ```

3. **Backend Supabase Storage:**
   ```typescript
   // src/storage/file/supabase-file.storage.ts
   async save(userId: string, filename: string, buffer: Buffer) {
       const path = `${userId}/${filename}`;
       const { data, error } = await supabase.storage
           .from('pdfs')
           .upload(path, buffer);
       return path;
   }

   async get(userId: string, filename: string) {
       const path = `${userId}/${filename}`;
       const { data, error } = await supabase.storage
           .from('pdfs')
           .download(path);
       return Buffer.from(await data.arrayBuffer());
   }
   ```

### Supabase vs AWS Comparison

| Feature | AWS | Supabase |
|---------|-----|----------|
| Database | RDS PostgreSQL | PostgreSQL (managed) |
| File Storage | S3 | Supabase Storage (S3-compatible) |
| Auth | Auth0 | Supabase Auth (built-in) |
| Setup Complexity | High | Low |
| Cost (small scale) | Pay-per-use | Free tier available |
| Scalability | Unlimited | Limited on free/Pro |

---

## 🛠️ Local Development

```bash
# Install dependencies
npm install

# Start development server
npm run start:dev

# Application runs at http://localhost:3001
```

---

## 📁 Project Structure

```
beyond-pdf/
├── public/                    # Frontend static files
│   ├── index.html
│   ├── css/
│   ├── js/
│   │   ├── core/             # Core services
│   │   │   ├── auth-service.js
│   │   │   ├── document-manager.js
│   │   │   └── subscription-service.js
│   │   └── features/         # Feature modules
│   └── lib/                  # Third-party libraries
├── src/                      # NestJS Backend
│   ├── main.ts
│   ├── app.module.ts
│   ├── config/               # Configuration
│   ├── auth/                 # Authentication (Auth0 JWT)
│   ├── pdf/                  # PDF generation
│   ├── storage/              # Storage abstraction
│   │   ├── interfaces/
│   │   ├── repositories/     # User data (JSON/PostgreSQL)
│   │   └── file/             # File storage (FS/S3)
│   ├── subscription/         # Subscription management
│   └── upload/               # File uploads
├── data/                     # Local JSON storage (dev)
├── uploads/                  # Local file storage (dev)
└── .env                      # Environment variables
```

---

## 📞 Support

For issues or questions, contact the development team.
