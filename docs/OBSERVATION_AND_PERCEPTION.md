# Observation and perception

Each observation includes a random ID, adapter, epoch time and structured state. Sorted JSON of the state feeds a SHA-256 fingerprint independent of timestamp. Changes to included fields invalidate pending actions. Unobserved fields and content outside truncation limits can still change.

Screenshots require ALLOW_SCREEN=1 and a reviewed screenshot action. Desktop capture uses pywinauto and Pillow. There is no separate MSS dependency. Optional pytesseract produces word boxes from contrast-adjusted grayscale pixels. Point accepts an OCR region ID and exact image digest. It rejects scores below 85, recaptures before clicking and checks the foreground handle. No raw model-specified coordinates or fabricated visual descriptions are accepted.

The latest PNG is available only while the execution is active. The Computer view shows the last approved capture. The model receives structured observations and OCR text, never the PNG. OCR can be wrong. Minimize overlapping windows and test scaling in a disposable session.
