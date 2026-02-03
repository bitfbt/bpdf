FROM node:18-bullseye

# 1. Install Python 3 and Pip (Required for edit_pdf.py)
RUN apt-get update && apt-get install -y python3 python3-pip

# 2. Install Python Dependencies
# We use 'fitz' and 'pymupdf' for PDF manipulation
RUN pip3 install pymupdf fitz

# 3. Setup Node.js Application
WORKDIR /app

# Install dependencies first (Caching layer)
COPY package*.json ./
RUN npm install

# Copy source code
COPY . .

# Build the NestJS application
RUN npm run build

# 4. expose port and start
EXPOSE 3000
CMD ["npm", "run", "start:prod"]
