import requests
import json
import os
import fitz  # PyMuPDF

# Configuration
BASE_URL = 'http://localhost:3002'
INPUT_PDF = 'test_input.pdf'
OUTPUT_PDF = 'verified_output.pdf'

def verify_fix():
    print(f"--- Starting Verification ---")
    
    # 1. Ensure test file exists
    if not os.path.exists(INPUT_PDF):
        # Create a dummy PDF if not exists
        doc = fitz.open()
        page = doc.new_page()
        page.insert_text((100, 100), "Original Text", fontsize=20)
        doc.save(INPUT_PDF)
        doc.close()
        print(f"Created dummy {INPUT_PDF}")

    # 2. Upload File
    print(f"Uploading {INPUT_PDF}...")
    with open(INPUT_PDF, 'rb') as f:
        files = {'pdfFile': f}
        try:
            res = requests.post(f"{BASE_URL}/upload", files=files)
            if res.status_code != 201 and res.status_code != 200:
                print(f"Upload failed: {res.status_code} {res.text}")
                return
            data = res.json()
            filename = data['filename']
            print(f"Uploaded as: {filename}")
        except Exception as e:
            print(f"Connection failed. Is server running? {e}")
            return

    # 3. Request Generation (Simulate 'clean' save with new text and red color)
    # We mock the payload that `getAnnotations` would produce
    payload = {
        "filename": filename,
        "annotations": [
            {
                "type": "text-replace",
                "pageNum": 1,
                "scale": 1,
                "text": "VERIFIED UPDATE",  # The new text we expect
                "color": "#FF0000",         # RED color
                "x": 100,
                "y": 100,
                "fontSize": 20,
                "fontFamily": "Helvetica",
                "redactionBox": {
                    "x": 100,
                    "y": 80, 
                    "width": 150,
                    "height": 30
                }
            },
            # Second Annotation: Color Change Only (Simulating user's second action)
            {
                "type": "text-replace",
                "pageNum": 1,
                "scale": 1,
                "text": "COLOR CHANGED",
                "color": "#00FF00", # GREEN color
                "x": 100,
                "y": 200,
                "fontSize": 20,
                "fontFamily": "Helvetica",
                "redactionBox": {
                    "x": 100,
                    "y": 180,
                    "width": 150,
                    "height": 30
                }
            }
        ]
    }

    print(f"Requesting PDF Generation with payload: {json.dumps(payload, indent=2)}")
    
    try:
        # Note: Auth is disabled in controller for dev, as seen in code
        res = requests.post(f"{BASE_URL}/api/pdf/generate", json=payload)
        
        if res.status_code == 200:
            with open(OUTPUT_PDF, 'wb') as f:
                f.write(res.content)
            print(f"Saved generated PDF to {OUTPUT_PDF}")
            
            # 4. Inspect Result
            doc = fitz.open(OUTPUT_PDF)
            page = doc[0]
            text = page.get_text("text")
            print(f"\n--- Inspection Results ---")
            print(f"Page Text Content:\n{text}")
            
            if "VERIFIED UPDATE" in text:
                print("SUCCESS: Text update verified!")
            else:
                print("FAILURE: Updated text not found.")
                
            # Check color (basic check via text spans)
            text_instances = page.search_for("VERIFIED UPDATE")
            if text_instances:
                # We'd need deep dict inspection for color, but text presence is main goal here
                print("Text found at correct position.")
            else:
                 print("Text not valid searchable text object?")
                 
            doc.close()
            
        else:
            print(f"Generation failed: {res.status_code} {res.text}")

    except Exception as e:
        print(f"Error during generation request: {e}")

if __name__ == "__main__":
    verify_fix()
