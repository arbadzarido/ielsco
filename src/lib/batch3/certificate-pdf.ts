"use client";

// Batch 3 Certificate of Completion as a PDF, drawn in the browser with jsPDF (the library the IELS Test certificate
// already uses). Every field comes from the database record (b3_certificates), never from the form.
import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import { certificateText, type CertificateData } from "./certificate-text";

const NAVY: [number, number, number] = [47, 65, 87];
const RED: [number, number, number] = [229, 102, 104];
const GREY: [number, number, number] = [102, 118, 138];

async function imageData(src: string): Promise<string | null> {
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(typeof r.result === "string" ? r.result : null);
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function buildCertificatePdf(c: CertificateData): Promise<jsPDF> {
  const t = certificateText(c);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const cx = W / 2;
  doc.setProperties({ title: `${t.title} — ${t.name}`, subject: "IELSco Batch 3", author: "IELSco", creator: "IELSco" });

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, W, H, "F");
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(1.2);
  doc.rect(10, 10, W - 20, H - 20);
  doc.setDrawColor(...RED);
  doc.setLineWidth(0.4);
  doc.rect(13.5, 13.5, W - 27, H - 27);
  doc.setFillColor(...RED);
  doc.rect(cx - 20, 13.5, 40, 1.6, "F");

  const logo = await imageData("/images/logos/iels_horizontal_navy.png");
  if (logo) doc.addImage(logo, "PNG", cx - 26, 24, 52, 52 * (409 / 1564), undefined, "FAST");
  else { doc.setFont("helvetica", "bold"); doc.setFontSize(22); doc.setTextColor(...NAVY); doc.text("IELSco", cx, 34, { align: "center" }); }

  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(30);
  doc.text(t.title.toUpperCase(), cx, 56, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(13);
  doc.setTextColor(...GREY);
  doc.text(t.lead, cx, 70, { align: "center" });

  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  let size = 34;
  doc.setFontSize(size);
  while (doc.getTextWidth(t.name) > W - 70 && size > 20) { size -= 1; doc.setFontSize(size); }
  doc.text(t.name, cx, 86, { align: "center" });
  doc.setDrawColor(...RED);
  doc.setLineWidth(0.6);
  doc.line(cx - 55, 91, cx + 55, 91);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(13);
  doc.setTextColor(...NAVY);
  doc.text(t.body, cx, 102, { align: "center" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(t.roleLine, cx, 111, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...GREY);
  doc.text(t.thanks, cx, 121, { align: "center" });

  // Signatory (left), issue details (centre), verification QR (right).
  const baseY = 160;
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.4);
  doc.line(40, baseY, 110, baseY);
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(t.signatoryName, 75, baseY + 6, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...GREY);
  doc.text(t.signatoryTitle, 75, baseY + 11, { align: "center" });

  doc.setTextColor(...NAVY);
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.text("Issued", cx, baseY - 6, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.text(t.issued, cx, baseY, { align: "center" });
  doc.setFont("helvetica", "bold");
  doc.text("Certificate ID", cx, baseY + 7, { align: "center" });
  doc.setFont("courier", "bold");
  doc.text(t.id, cx, baseY + 12.5, { align: "center" });

  try {
    const qr = await QRCode.toDataURL(t.verify, { margin: 0, width: 240, color: { dark: "#2F4157", light: "#FFFFFF" } });
    doc.addImage(qr, "PNG", W - 72, baseY - 22, 26, 26);
  } catch { /* the link below still verifies */ }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...GREY);
  doc.text("Verify at", W - 59, baseY + 9, { align: "center" });
  doc.text(t.verify.replace("https://", ""), W - 59, baseY + 13, { align: "center" });

  return doc;
}

export async function downloadCertificate(c: CertificateData) {
  const doc = await buildCertificatePdf(c);
  const safe = c.full_name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  doc.save(`IELSco-Batch-3-Certificate-${safe}.pdf`);
}
