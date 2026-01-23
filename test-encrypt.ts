
import { PDFDocument } from 'pdf-lib';

async function test() {
    try {
        const doc = await PDFDocument.create();
        const page = doc.addPage();
        page.drawText('Test');

        console.log('Document created');

        // @ts-ignore
        if (typeof doc.encrypt !== 'function') {
            console.error('ERROR: doc.encrypt is NOT a function!');
            return;
        }

        // @ts-ignore
        doc.encrypt({
            userPassword: 'test',
            ownerPassword: 'test',
            permissions: {
                printing: 'highResolution',
                modifying: false,
                copying: false,
                annotating: false,
                fillingForms: false,
                contentAccessibility: false,
                documentAssembly: false,
            }
        });

        console.log('Encryption settings applied');

        const pdfBytes = await doc.save();
        console.log('Document saved, bytes:', pdfBytes.length);

    } catch (e) {
        console.error('Test failed:', e);
    }
}

test();
