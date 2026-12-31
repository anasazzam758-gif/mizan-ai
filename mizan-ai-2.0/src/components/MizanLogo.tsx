import React from "react";
import Image from "next/image";

interface MizanLogoProps {
  className?: string;
  size?: number;
}

export function MizanLogo({ className = "", size = 34 }: MizanLogoProps) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`relative inline-flex shrink-0 items-center justify-center bg-transparent ${className}`}
    >
      <Image
        src="/mizanak-logo.png"
        alt="Mizanak AI Logo"
        width={size}
        height={size}
        priority
        className="h-full w-full object-contain"
      />
    </span>
  );
}
