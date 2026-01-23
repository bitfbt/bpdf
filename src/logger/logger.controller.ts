import { Controller, Post, Body, Res } from '@nestjs/common';
import { Response } from 'express';
import { appendFile } from 'fs';
import { join } from 'path';

@Controller('api/log')
export class LoggerController {
    @Post()
    logMessage(@Body() body: any, @Res() res: Response) {
        const { level, message, details } = body;
        const timestamp = new Date().toISOString();
        const logLine = `[${timestamp}] [${level || 'INFO'}] ${message} ${details ? JSON.stringify(details) : ''}\n`;

        const logPath = join(__dirname, '..', '..', 'logs', 'debug.log');

        // Ensure logs dir exists (though server.js likely created it)
        // For simplicity, assuming logs/ exists as per existing app structure.

        appendFile(logPath, logLine, (err) => {
            if (err) console.error('Error writing to log file:', err);
        });

        console.log(logLine.trim());
        return res.status(200).send('Logged');
    }
}
