import { Button } from "@react-email/components";
import type { ReactNode } from "react";

interface CtaButtonProps {
  readonly href: string;
  readonly children: ReactNode;
}

export function CtaButton({ href, children }: CtaButtonProps) {
  return (
    <Button
      href={href}
      className="bg-black text-white px-6 py-3 rounded-md font-medium"
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </Button>
  );
}
