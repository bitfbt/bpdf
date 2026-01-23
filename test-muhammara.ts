
const muhammara = require('muhammara');
const fs = require('fs');
const path = require('path');
const { PDFDocument } = require('pdf-lib');

async function test() {
    try {
        console.log('Creating test PDF...');
        const doc = await PDFDocument.create();
        doc.addPage().drawText('Test Content');
        const pdfBytes = await doc.save();

        const inputPath = path.join(__dirname, 'test_input.pdf');
        const outputPath = path.join(__dirname, 'test_encrypted.pdf');

        fs.writeFileSync(inputPath, pdfBytes);
        console.log('Test PDF created at', inputPath);

        console.log('Encrypting with muhammara...');

        // muhammara.recrypt(sourcePath, destPath, options)
        muhammara.recrypt(inputPath, outputPath, {
            password: 'password123',
            ownerPassword: 'ownerPassword123',
            userProtectionFlag: 4
        });

        if (fs.existsSync(outputPath)) {
            console.log('SUCCESS: Encrypted PDF created at', outputPath);
            console.log('Size:', fs.statSync(outputPath).size);

            // Cleanup
            // fs.unlinkSync(inputPath);
            // fs.unlinkSync(outputPath);
        } else {
            console.error('FAILURE: Output file not found');
        }

    } catch (e) {
        console.error('Test failed:', e);
    }
}

test();
