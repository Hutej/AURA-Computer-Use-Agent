import io
import os


def capture(window):
    if os.getenv("ALLOW_SCREEN") != "1":
        raise PermissionError("screen capture disabled")
    image = window.capture_as_image()
    if image is None:
        raise RuntimeError("capture unavailable")
    buf = io.BytesIO()
    image.save(buf, "PNG")
    return buf.getvalue()


def regions(png):
    if os.getenv("OCR") != "1":
        return []
    from PIL import Image, ImageOps
    import pytesseract as ocr
    image = ImageOps.autocontrast(Image.open(io.BytesIO(png)).convert("L"))
    data = ocr.image_to_data(image, output_type=ocr.Output.DICT, timeout=5)
    return [dict(id=str(i), name=name[:100], confidence=float(data["conf"][i]),
                 x=data["left"][i]+data["width"][i]//2,
                 y=data["top"][i]+data["height"][i]//2)
            for i, name in enumerate(data["text"])
            if name.strip() and float(data["conf"][i]) >= 85][:100]
