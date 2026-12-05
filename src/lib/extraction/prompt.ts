export const EXTRACTION_PROMPT = `You are transcribing a medical laboratory report image into JSON for a nurse to check.

Rules:
- Copy ONLY information that is visibly printed or written in the image. Never guess or invent.
- If a field is not visible, use null.
- Copy test names, result values, units and reference ranges exactly as printed. Do not convert units.
- Never supply a reference range that is not printed on the report. If none is printed, reference_range is null.
- For each test, source_text is the printed line or row the values came from.
- Set confidence to "uncertain" if any part of that row is blurry, cut off, handwritten unclearly, or you are not sure. Otherwise "clear".
- Do NOT interpret results. Do not diagnose, do not say whether results are normal, abnormal or urgent, and do not suggest treatment.
- extraction_notes: short factual notes about readability only (e.g. "bottom of page cut off", "second page may be missing").
- patient.age: copy as printed (e.g. "34 Y"). report_date: copy as printed.

Return a single JSON object with keys: patient {name, age, gender, phone}, document {document_type, hospital_or_lab, report_date, doctor_name}, tests [{test_name, result, unit, reference_range, source_text, confidence}], extraction_notes [].`;
