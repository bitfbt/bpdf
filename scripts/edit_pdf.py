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
                # Convert Konva (scaled) coords to PDF (unscaled) coords
                rx = rbox['x'] / scale
                ry = rbox['y'] / scale
                rw = rbox['width'] / scale
                rh = rbox['height'] / scale
                
                # Create rect
                rect = fitz.Rect(rx, ry, rx + rw, ry + rh)
                
                # Add Redaction
                # If backgroundColor is provided (Legacy Mode), fill with it.
                # If None (Seamless Mode), fill=None (Transparent) and preserve images.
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
                
                # fill=False means transparent redaction (just removes content)
                # If fill_color is None, we must pass False to avoid default white.
                if fill_color is None:
                    page.add_redact_annot(rect, fill=False)
                else:
                    page.add_redact_annot(rect, fill=fill_color)
                
                # images=0, graphics=0 -> Be conservative, only remove text?
                # Actually, standard redaction removes everything. 
                # But for 'Moving Text', we want to keep background.
                # images=0 means "Do not redact images".
                # graphics=0 means "Do not redact line art".
                # So only text is removed.
                page.apply_redactions(images=0, graphics=0)
                print(f"Applied redaction on page {page_num+1} (Fill: {fill_color})")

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
                font_style = change.get('fontStyle', '') or '' # Ensure string
                
                # Simple loose matching
                if 'times' in font_family.lower() or 'serif' in font_family.lower():
                    font_code = 'tiro'
                elif 'courier' in font_family.lower() or 'mono' in font_family.lower():
                    font_code = 'cour'
                else:
                    font_code = 'helv'
                
                if 'bold' in font_style.lower():
                    font_code += 'b'
                if 'italic' in font_style.lower():
                    font_code += 'i'
                
                fontsize = change.get('fontSize', 12) / scale
                
                # Position Calculation
                tx = change['x'] / scale
                ty = change['y'] / scale
                
                # fitz.insert_text expects point to be the baseline
                insertion_point = (tx, ty + fontsize)

                # Color: Handle Hex or RGB
                color_val = change.get('color', '#000000')
                color = (0, 0, 0)
                try:
                    if color_val.startswith('#'):
                        h = color_val.lstrip('#')
                        if len(h) == 6:
                            color = tuple(int(h[i:i+2], 16)/255 for i in (0, 2, 4))
                    elif color_val.startswith('rgb'):
                        parts = color_val.replace('rgb(','').replace(')','').split(',')
                        if len(parts) == 3:
                            color = tuple(int(p)/255 for p in parts)
                except:
                   pass

                print(f"DEBUG: Inserting '{text[:10]}...' Font: {font_code} (Style: {font_style}) Color: {color} at {insertion_point}")
                
                print(f"DEBUG: Inserting '{text[:10]}...' Font: {font_code} (Style: {font_style}) Color: {color} at {insertion_point}")
                sys.stdout.flush()
                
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
                    print(f"Error inserting text with font {font_code}: {e}")
                    sys.stdout.flush()
                    # Fallback to Helvetica if specialized font fails
                    try:
                        print(f"Attempting fallback to Helvetica...")
                        page.insert_text(
                            insertion_point, 
                            text, 
                            fontsize=fontsize, 
                            fontname="helv",
                            color=color
                        )
                        print(f"Fallback insertion successful.")
                    except Exception as e2:
                        print(f"Critical error: Fallback insertion also failed: {e2}")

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
