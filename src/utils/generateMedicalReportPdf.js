import jsPDF from "jspdf";

function safe(v) {
  return v === null || v === undefined ? "" : String(v);
}

function line(doc, x1, y1, x2, y2) {
  doc.line(x1, y1, x2, y2);
}

function labelValue(doc, x, y, label, value, labelW = 40, valueW = 60) {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(label, x, y);
  doc.setFont("helvetica", "bold");
  doc.text(safe(value).slice(0, 45), x + labelW, y);
  // underline
  doc.setDrawColor(120);
  line(doc, x + labelW, y + 1, x + labelW + valueW, y + 1);
  doc.setDrawColor(0);
}

export async function generateMedicalReportPdf(pdfData) {
  const { patient, appointment, lab, xray, doctor } = pdfData;

  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 36;

  let y = 40;

  // Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Physical / Medical Examination Report", W / 2, y, { align: "center" });

  y += 18;
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");

  // Header rows (like the form)
  const reportDate = safe(appointment?.preferred_date || new Date().toISOString().slice(0, 10));
  const company = safe(appointment?.company_name || appointment?.company || "");
  const fullName = safe(patient?.full_name || "");
  const saNo = safe(appointment?.sa_no || "");
  const gender = safe(patient?.gender || "");
  const birth = safe(patient?.birth_date || patient?.birthdate || "");
  const status = safe(appointment?.status || "");
  const age = safe(patient?.birth_date ? "" : "") || ""; // leave if not computed server-side
  const address = safe(patient?.address || "");
  const contact = safe(patient?.contact_no || patient?.phone || "");
  const heightFt = safe(patient?.height_ft || "");
  const heightIn = safe(patient?.height_in || "");
  const weight = safe(patient?.weight_lbs || patient?.weight || "");

  labelValue(doc, M, y, "Date:", reportDate, 35, 120);
  labelValue(doc, M + 240, y, "Company:", company, 55, 170);

  y += 16;
  labelValue(doc, M, y, "Patient’s name:", fullName, 75, 180);
  labelValue(doc, M + 320, y, "SA No:", saNo, 40, 120);

  y += 16;
  labelValue(doc, M, y, "Gender:", gender, 45, 90);
  labelValue(doc, M + 170, y, "Birth Date:", birth, 60, 110);
  labelValue(doc, M + 340, y, "Status:", status, 45, 120);

  y += 16;
  labelValue(doc, M, y, "Age:", age, 30, 60);
  labelValue(doc, M + 120, y, "Height:", `${heightFt} ft ${heightIn} in`, 45, 140);
  labelValue(doc, M + 320, y, "Weight:", `${weight} lbs`, 45, 120);

  y += 16;
  labelValue(doc, M, y, "Address:", address, 50, 250);
  labelValue(doc, M + 340, y, "Contact No.:", contact, 70, 120);

  y += 18;
  doc.setFont("helvetica", "bold");
  doc.text("MEDICAL HISTORY", M, y);

  y += 10;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text("Health history (Previous Ailment)", M, y);

  // (Checkbox area placeholder – you’ll wire later)
  y += 10;
  doc.setFontSize(7.5);
  doc.text("Allergies  Asthma  Chickenpox  Diabetes  Epilepsy  German Measles  Cancer  Hernia  Kidney Problem  Thyroid", M, y);
  y += 10;
  doc.text("Gastritis  Blood problem  Anemia/Bleeding/Clotting  Heart disease  Hepatitis  Hypertension  Ulcers  PTB  Vertigo", M, y);
  y += 10;
  doc.text("Psychological Disorder", M, y);

  y += 12;
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.text("SOCIAL HISTORY", M, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  y += 12;
  doc.text("Smoker: ______    No. of packs/day: ______    Alcohol drinker: ______    No. of years: ______", M, y);

  y += 14;
  doc.setFontSize(8.5);
  doc.text("Present illness:", M, y);
  line(doc, M + 70, y + 2, W - M, y + 2);

  y += 14;
  doc.text("Medication (previously and presently taking):", M, y);
  line(doc, M + 210, y + 2, W - M, y + 2);

  y += 14;
  doc.text("Allergies (food, medicines, environmental, etc.):", M, y);
  line(doc, M + 225, y + 2, W - M, y + 2);

  y += 14;
  doc.text("Operation / hospitalization:", M, y);
  line(doc, M + 130, y + 2, W - M, y + 2);

  // Physical exam
  y += 18;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("PHYSICAL EXAMINATION", M, y);

  y += 10;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);

  const leftCol = ["Skin", "Head", "Ears", "Eyes", "Nose", "Neck/throat", "Heart", "Chest/lungs"];
  const rightCol = ["Breast", "Abdomen", "Anal/inguinal", "Back", "Extremities", "Others"];

  let yy = y + 12;
  leftCol.forEach((k) => {
    doc.text(`${k}:`, M, yy);
    line(doc, M + 70, yy + 2, M + 250, yy + 2);
    yy += 12;
  });

  yy = y + 12;
  rightCol.forEach((k) => {
    doc.text(`${k}:`, M + 290, yy);
    line(doc, M + 370, yy + 2, W - M, yy + 2);
    yy += 12;
  });

  y = Math.max(y + 12 + leftCol.length * 12, y + 12 + rightCol.length * 12) + 8;

  // Vitals + vision + OB + dental (compressed placeholders)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("VITAL SIGNS", M, y);

  y += 12;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("BP: ______ mmHg    PR: ______ /bpm    RR: ______ /min    TEMP: ______ °C", M, y);

  y += 14;
  doc.setFont("helvetica", "bold");
  doc.text("VISUAL ACUITY", M, y);
  doc.setFont("helvetica", "normal");
  y += 12;
  doc.text("OD ___   OS ___   OU ___   (w/o glasses)     OD ___   OS ___   OU ___   (w/ glasses)     Near: OD ___ OS ___ OU ___", M, y);

  y += 14;
  doc.setFont("helvetica", "bold");
  doc.text("ISHIHARA TEST", M, y);
  doc.setFont("helvetica", "normal");
  y += 12;
  doc.text("Normal ____   Defective ____", M, y);

  y += 14;
  doc.setFont("helvetica", "bold");
  doc.text("OB / Gyne", M, y);
  doc.setFont("helvetica", "normal");
  y += 12;
  doc.text("LMP ________   OB Score ________   Interval ________   Duration ________   Dysmenorrhea ________", M, y);

  y += 14;
  doc.setFont("helvetica", "bold");
  doc.text("DENTAL EXAMINATION", M, y);
  doc.setFont("helvetica", "normal");
  y += 12;
  doc.text("Oral Prophylaxis ______   Fillings ______   Extraction ______   Others ______   Attending Dentist: ________", M, y);

  // Lab and diagnostic (auto-fill what you have)
  y += 18;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("LABORATORY AND DIAGNOSTIC EXAMINATION", M, y);

  y += 10;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);

  // Simple 2-column table: Result / Findings (your lab table uses text fields; we place in “Result”)
  const tableTop = y + 10;
  const rowH = 12;

  const rows = [
    ["Hematology (CBC)", safe(lab?.cbc || "")],
    ["Urinalysis", safe(lab?.urinalysis || "")],
    ["Fecalysis", safe(lab?.fecalysis || "")],
    ["Chest X-Ray", safe(xray?.findings || lab?.chest_xray || "")], // prefer radiologist findings
    ["ECG", safe(lab?.ecg || "")],
    ["Psycho Test", safe(lab?.psycho_test || "")],
    ["HBsAg", safe(lab?.hbsag || "")],
    ["Pregnancy Test", safe(lab?.pregnancy_test || "")],
    ["Blood Type", safe(lab?.blood_type || lab?.blood_typing || "")],
    ["Drug Test", safe(lab?.drug_test || "")],
  ];

  // headers
  doc.setFont("helvetica", "bold");
  doc.text("Test", M, tableTop);
  doc.text("Result / Findings", M + 180, tableTop);

  doc.setFont("helvetica", "normal");
  rows.forEach((r, idx) => {
    const ry = tableTop + (idx + 1) * rowH;
    doc.text(r[0], M, ry);
    doc.text(r[1].slice(0, 55) || "__________", M + 180, ry);
  });

  y = tableTop + (rows.length + 1) * rowH + 10;

  // Doctor final (required evaluation)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("Evaluations:", M, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  y += 12;
  doc.text(safe(doctor?.evaluation || "").slice(0, 120) || "______________________________________________________________", M, y);

  y += 14;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("Remarks:", M, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  y += 12;
  doc.text(safe(doctor?.remarks || "").slice(0, 120) || "______________________________________________________________", M, y);

  y += 14;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("Recommendations:", M, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  y += 12;
  doc.text(safe(doctor?.recommendation || "").slice(0, 120) || "______________________________________________________________", M, y);

  // Consent (compressed)
  y += 18;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.text(
    "Note: This certificate does not cover disease that would require special procedures and examinations... Valid only for three (3) months from date of examination.",
    M,
    y,
    { maxWidth: W - M * 2 }
  );

  // footer signature lines
  y += 28;
  doc.setFontSize(8.5);
  doc.text("____________________________", W - M - 170, y);
  doc.text("Examining Physician", W - M - 150, y + 12);

  doc.save(`Medical-Examination-Report-${safe(fullName).replace(/\s+/g, "_") || "patient"}.pdf`);
}
