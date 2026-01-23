// Select a single text node
selectNode(textNode, stage) {
    // Deselect previous
    if (this.selectedNode && this.selectedNode !== textNode) {
        // If it was a block, it might have fill/stroke. Text node usually doesn't need reset unless we styled it on selection.
        // But let's be safe.
    }

    this.selectedNode = textNode;

    // Attach transformer
    this.transformer.nodes([textNode]);
    this.transformer.show();
    this.transformer.moveToTop();

    // Update Side Panel (if exists)
    if (this.props.fontSize) {
        this.props.fontSize.value = Math.round(textNode.fontSize());
    }

    textNode.getLayer().batchDraw();
}

// Edit a single text node
editNode(textNode, stage) {
    // Ref: https://konvajs.org/docs/sandbox/Editable_Text.html
    textNode.hide();
    this.transformer.hide();

    const layer = textNode.getLayer();
    layer.batchDraw();

    // Create Textarea
    const textPosition = textNode.absolutePosition();
    const stageBox = stage.container().getBoundingClientRect();
    const areaPosition = {
        x: stageBox.left + textPosition.x + window.scrollX,
        y: stageBox.top + textPosition.y + window.scrollY,
    };

    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);

    textarea.value = textNode.text();
    textarea.style.position = 'absolute';
    textarea.style.zIndex = '10000000'; // Make sure it's on top of everything!
    textarea.style.top = areaPosition.y + 'px';
    textarea.style.left = areaPosition.x + 'px';
    textarea.style.width = textNode.width() - textNode.padding() * 2 + 'px';
    textarea.style.height = textNode.height() - textNode.padding() * 2 + 5 + 'px';
    textarea.style.fontSize = textNode.fontSize() + 'px';
    textarea.style.border = 'none';
    textarea.style.padding = '0px';
    textarea.style.margin = '0px';
    textarea.style.overflow = 'hidden';
    textarea.style.background = 'none';
    textarea.style.outline = 'none';
    textarea.style.resize = 'none';
    textarea.style.lineHeight = textNode.lineHeight();
    textarea.style.fontFamily = textNode.fontFamily();
    textarea.style.transformOrigin = 'left top';
    textarea.style.textAlign = textNode.align();
    textarea.style.color = textNode.fill();

    // Rotation
    const rotation = textNode.rotation();
    let transform = '';
    if (rotation) {
        transform += 'rotateZ(' + rotation + 'deg)';
    }

    let px = 0;
    // also we need to slightly move textarea on firefox
    // because it jumps a bit
    var isFirefox =
        navigator.userAgent.toLowerCase().indexOf('firefox') > -1;
    if (isFirefox) {
        px += 2 + Math.round(textNode.fontSize() / 20);
    }
    transform += 'translateY(-' + px + 'px)';

    textarea.style.transform = transform;
    textarea.style.height = 'auto'; // Auto expand height

    // Focus
    textarea.focus();

    const removeTextarea = () => {
        textarea.parentNode.removeChild(textarea);
        window.removeEventListener('click', handleOutsideClick);

        textNode.show();
        this.transformer.show();
        layer.batchDraw();
    };

    const handleOutsideClick = (e) => {
        if (e.target !== textarea) {
            textNode.text(textarea.value);
            removeTextarea();
        }
    };

    textarea.addEventListener('keydown', (e) => {
        // shift+enter for new line
        if (e.keyCode === 13 && !e.shiftKey) {
            textNode.text(textarea.value);
            removeTextarea();
        }
        if (e.keyCode === 27) { // Escape
            removeTextarea();
        }
    });

    // Adjust width on input
    textarea.addEventListener('keydown', function () {
        // Optional: auto-resize logic
    });

    setTimeout(() => {
        window.addEventListener('click', handleOutsideClick);
    });
}
