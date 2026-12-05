import { QRCodeSVG } from 'qrcode.react';


/** The link drawn in the page, so the access token it holds goes to no external service. */
export function RemoteQrCode({ link }: { readonly link: string }) {
  return (
    <div className="self-center rounded-xl bg-white p-3">
      <QRCodeSVG value={link} size={208} level="M" role="img" aria-label="QR code with the link to this server" />
    </div>
  );
}
