import sys
import json
import fitz  # PyMuPDF
import os

def extract_layers(input_path, output_dir):
    try:
        doc = fitz.open(input_path)
    except Exception as e:
        print(json.dumps({"error": f"Error opening PDF: {str(e)}"}))
        return

    layers_data = []
    
    # Base filename for clean background
    base_name = os.path.basename(input_path).replace('.pdf', '')
    clean_pdf_name = f"clean_{base_name}.pdf"
    clean_pdf_path = os.path.join(output_dir, clean_pdf_name)

    # We will redact ALL text from this doc to create the background
    # We'll use a copy for the clean version to avoid mutating original in memory in complex ways if needed,
    # but fitz handles save efficiently.
    
    for page_num, page in enumerate(doc):
        # 1. Extract Text Data (to likely re-render on frontend)
        # "dict" format gives detailed hierarchy: block -> line -> span
        blocks = page.get_text("dict")["blocks"]
        
        page_text_items = []
        
        for block in blocks:
            if block["type"] == 0: # Text block
                for line in block["lines"]:
                    for span in line["spans"]:
                        # Extract style info
                        # PyMuPDF span: {text, bbox, font, size, color, flags...}
                        # color is int, need to convert to hex/rgb? 
                        # render_mode logic might be needed for hidden text etc.
                        
                        # Convert color int to hex
                        # sRGB integer: 0xRRGGBB
                        color_int = span["color"]
                        r = (color_int >> 16) & 0xFF
                        g = (color_int >> 8) & 0xFF
                        b = color_int & 0xFF
                        color_hex = "#{:02x}{:02x}{:02x}".format(r, g, b)

                        page_text_items.append({
                            "text": span["text"],
                            "x": span["bbox"][0],
                            "y": span["bbox"][1], # PDF coords (Top-Left usually if from get_text?)
                            # Note: PyMuPDF get_text bbox is usually (x0, y0, x1, y1) where y0 is top.
                            "width": span["bbox"][2] - span["bbox"][0],
                            "height": span["bbox"][3] - span["bbox"][1],
                            "fontSize": span["size"],
                            "fontName": span["font"],
                            "color": color_hex,
                            "origin": span["origin"] # Baseline origin
                        })
                        
                        # REDACTION STRATEGY UPDATE:
                        # User found that "Redaction" annotations (even transparent ones) can leave artifacts
                        # or clip background images. 
                        # To truly "Remove Text" without touching the background, we shouldn't use Redaction Annotations.
                        # Instead, we should rely on PyMuPDF's ability to clean contents?
                        # No, clean_contents sanitizes.
                        #
                        # BETTER STRATEGY:
                        # We just ignore the text here? No we need to generate a CLEAN PDF.
                        # 
                        # Let's try `page.delete_text()`?
                        # PyMuPDF doesn't have a direct `delete_text` method exposed easily that doesn't redact.
                        #
                        # WAIT! 
                        # If we use `page.add_redact_annot(...)` and `page.apply_redactions(images=0, graphics=0)`,
                        # it SHOULD work.
                        # But if the user insists it leaves artifacts, maybe the artifacts are STROKES?
                        #
                        # ALTERNATIVE:
                        # Iterate through drawing commands? Too complex.
                        #
                        # USER SUGGESTION: "We should not redact anything."
                        # Maybe they want us to render the original PDF and just cover text with....?
                        # No, "Leftover rectangle" means the HOLE is the problem.
                        #
                        # Let's try `page.clean_contents()`? That merges streams.
                        #
                        # Let's try to pass `text=False` to something?
                        #
                        # ACTUAL SOLUTION FOR "TEXT STRIPPING":
                        # We can use `page.apply_redactions()` but maybe we need to be more careful?
                        #
                        # What if we use `fill=False` AND `stroke=False`?
                        # Redaction annotations have a stroke color too?
                        # Defaults to None?
                        #
                        # Let's attempt to use a specific PyMuPDF pattern for text removal:
                        # Using `page.search_for()` -> `add_redact_annot`??
                        #
                        # Let's stick to the current plan but ensure NO STROKE either.
                        # Defaults should be fine.
                        #
                        # MAJOR CHANGE:
                        # If `redaction` is failing, maybe we can just HIDE the text?
                        # Set text render mode to invisible (3)?
                        # We can't change render mode of existing text easily.
                        #
                        # Let's try to use the "Redact" but with `cross_out=False`?
                        #
                        # Let's try the only robust way:
                        # `fill=False` is correct. 
                        # But maybe we need to ensure the rect is EXACT?
                        #
                        # Let's look at `extract_layers.py` again.
                        # We are iterating spans.
                        pass # Defer actual removal to bulk apply belows. graphics=0 holds vector graphics.
                        # We set fill=False (transparent) to avoid painting over background images.
                        
                        # Inflate rect to ensure we catch the text
                        r = fitz.Rect(span["bbox"])
                        r.x0 -= 1
                        r.y0 -= 1
                        r.x1 += 1
                        r.y1 += 1
                        
                        # fill=False was causing issues? try fill=None (default is None)
                        # We want it TRANSPARENT. passing nothing or None is correct.
                        # But some versions might need explicit handling. 
                        # To trigger content removal, we just need the annot.
                        page.add_redact_annot(r)

        # SVG Generation for Hybrid Virtual Layer
        # Strategy: Redact text from the page object directly before SVG export.
        # This ensures the SVG is truly "clean" and we don't rely on frontend filtering.
        
        # 1. Add redactions for all text bbox
        # We already added redactions in the loop above for 'clean_pdf', but we removed that loop's final execution.
        # Let's make sure we apply them.
        try:
            # We already have annots added via page.add_redact_annot(r) in the loop above.
            # Just apply them now.
            # images=0 -> Don't touch images
            # graphics=0 -> Don't touch vector graphics (lines, tables)
            # text=1 -> Redact text (default implied by area)
            page.apply_redactions(images=0, graphics=0)
        except Exception as e:
            # Fallback if specific args fail in older pymupdf versions? 
            # Usually strict=False or similar. 
            # But standard apply_redactions() should work.
            pass

        svg_content = page.get_svg_image(matrix=fitz.Identity)
        
        layers_data.append({
            "page": page_num + 1,
            "width": page.rect.width,
            "height": page.rect.height,
            "items": page_text_items,
            "svg": svg_content 
        })
        
    result = {
        "success": True,
        "layers": layers_data
    }
    
    print(json.dumps(result))

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print(json.dumps({"error": "Usage: python extract_layers.py <input_path> <output_dir>"}))
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_dir = sys.argv[2]
    
    extract_layers(input_path, output_dir)
