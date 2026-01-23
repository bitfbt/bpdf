import sys
import json
import fitz  # PyMuPDF

def edit_pdf(input_path, output_path, changes_json_path):
    print(f"Opening PDF: {input_path}")
    try:
        doc = fitz.open(input_path)
    except Exception as e:
        print(f"Error opening PDF: {e}")
        return

    try:
        with open(changes_json_path, 'r', encoding='utf-8') as f:
            changes = json.load(f)
    except Exception as e:
        print(f"Error reading changes JSON: {e}")
        return

    print(f"Processing {len(changes)} changes...")

    for i, change in enumerate(changes):
        if change.get('type') == 'text-replace':
            page_num = change.get('pageNum', 1) - 1
            if page_num < 0 or page_num >= len(doc):
                print(f"Page {page_num} out of range")
                continue
            
            page = doc[page_num]
            scale = change.get('scale', 1.0)
            
            # 1. Redaction
            rbox = change.get('redactionBox')
            if rbox:
                # Backend Redaction: Coord Logic
                # "originalPatchX/Y" from Frontend are NATIVE PDF Coords (unscaled).
                # So we do NOT divide by scale here.
                rx = rbox['x']
                ry = rbox['y']
                rw = rbox['width']
                rh = rbox['height']
                
                # Create rect
                rect = fitz.Rect(rx, ry, rx + rw, ry + rh)
                
                # Add Redaction
                bg_color_str = change.get('backgroundColor')
                fill_color = None
                
                if bg_color_str:
                    try:
                        if bg_color_str.startswith('#'):
                             h = bg_color_str.lstrip('#')
                             if len(h) == 6:
                                fill_color = tuple(int(h[i:i+2], 16)/255 for i in (0, 2, 4))
                        elif bg_color_str.startswith('rgb'):
                             parts = bg_color_str.replace('rgb(','').replace(')','').split(',')
                             if len(parts) == 3:
                                 fill_color = tuple(int(p)/255 for p in parts)
                    except:
                        pass # Fallback to None
                
                # Apply (fill=Color or Transparent)
                if fill_color is None:
                    page.add_redact_annot(rect, fill=False)
                else:
                    page.add_redact_annot(rect, fill=fill_color)
                
                # Sanitize text under the box
                page.apply_redactions(images=0, graphics=0)


            # 2. Insert New Text
            text = change.get('text', '')
            if text:
                # Font Logic
                font_map = {
                    'Times New Roman': 'tiro',
                    'Courier New': 'cour',
                    'Arial': 'helv',
                    'Helvetica': 'helv'
                }
                font_family = change.get('fontFamily', 'Helvetica')
                # Simple loose matching
                if 'times' in font_family.lower() or 'serif' in font_family.lower():
                    font_code = 'tiro'
                elif 'courier' in font_family.lower() or 'mono' in font_family.lower():
                    font_code = 'cour'
                else:
                    font_code = 'helv'
                
                if 'bold' in change.get('fontStyle', ''):
                    font_code += 'b'
                if 'italic' in change.get('fontStyle', ''):
                    font_code += 'i'
                
                fontsize = change.get('fontSize', 12) / scale
                
                # Position Calculation
                # Konva X,Y is Top-Left of text box
                tx = change['x'] / scale
                ty = change['y'] / scale
                
                # fitz.insert_text expects point to be the baseline start
                insertion_point = (tx, ty + fontsize)

                # Color: Parse 'color' from Konva (Hex or Name)
                color = (0, 0, 0)
                c_str = change.get('color')
                if c_str:
                     try:
                        if c_str.startswith('#'):
                             h = c_str.lstrip('#')
                             if len(h) == 6:
                                color = tuple(int(h[i:i+2], 16)/255 for i in (0, 2, 4))
                        elif c_str.startswith('rgb'):
                             parts = c_str.replace('rgb(','').replace(')','').split(',')
                             if len(parts) == 3:
                                 color = tuple(int(p)/255 for p in parts)
                     except:
                        pass # Default black

                try:
                    page.insert_text(
                        insertion_point, 
                        text, 
                        fontsize=fontsize, 
                        fontname=font_code,
                        color=color
                    )
                    print(f"Inserted text on page {page_num+1}: {text[:20]}...")
                except Exception as e:
                    print(f"Error inserting text: {e}")

    try:
        doc.save(output_path)
        print(f"Saved to {output_path}")
    except Exception as e:
        print(f"Error saving PDF: {e}")

    doc.close()

if __name__ == "__main__":
    if len(sys.argv) < 4:
        print("Usage: python edit_pdf.py <input_path> <output_path> <changes_json_path>")
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    changes_json_path = sys.argv[3]
    
    edit_pdf(input_path, output_path, changes_json_path)
