import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
  sublabel?: string;
  className?: string;
}

/**
 * Renders a real, high-DPI scannable QR code using `qrcode.toDataURL`.
 * Uses a high-resolution PNG inside an <img> element so it prints razor-sharp
 * on A4 / A5 laser printers, PDF exports, and mobile screens without SVG clipping.
 */
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 84,
  label,
  sublabel,
  className = '',
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!value) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(value, {
      width: Math.max(480, size * 5),
      margin: 3,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!value) return null;

  return (
    <div className={`inline-flex flex-col items-center text-center ${className}`}>
      {label && (
        <div className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#0c3b4e]/75 mb-1 leading-tight max-w-[116px]">
          {label}
        </div>
      )}
      <div
        className="border border-slate-300 bg-white p-1 rounded-xs flex items-center justify-center shrink-0"
        style={{ width: size + 8, height: size + 8 }}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={label || 'QR Code'}
            width={size}
            height={size}
            className="block object-contain"
            style={{ width: size, height: size, imageRendering: 'pixelated' }}
          />
        ) : (
          <div className="text-[9px] text-slate-400">QR...</div>
        )}
      </div>
      {sublabel && (
        <div className="text-[8.5px] text-slate-500 mt-0.5 leading-tight max-w-[116px] break-all">
          {sublabel}
        </div>
      )}
    </div>
  );
};
