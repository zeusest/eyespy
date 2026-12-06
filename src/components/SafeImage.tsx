import React, { useState } from 'react';
import { Eye } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  title?: string;
  className?: string;
}

export const SafeImage: React.FC<SafeImageProps> = ({ src, alt, title, className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-zinc-200 text-zinc-600 p-4 text-center ${className}`}
      >
        <Eye className="h-6 w-6 text-zinc-500" />
        <span className="text-xs font-medium">{title || alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
