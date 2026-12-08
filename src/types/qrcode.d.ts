// Minimal types for the `qrcode` package (no @types/qrcode in this project).
declare module "qrcode" {
  type Options = { margin?: number; width?: number; errorCorrectionLevel?: "L" | "M" | "Q" | "H"; color?: { dark?: string; light?: string } };
  const QRCode: { toDataURL(text: string, options?: Options): Promise<string> };
  export default QRCode;
}
