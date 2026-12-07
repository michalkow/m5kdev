import { Link } from "@heroui/react";
import Markdown from "react-markdown";

export function SupportMessageBody({ children }: { children: string }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere] [&_p]:whitespace-pre-wrap [&_p+p]:mt-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:ps-5 [&_li+li]:mt-1 [&_pre]:my-2 [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-foreground/10 [&_pre]:p-2 [&_code]:font-mono [&_code]:text-xs [&_blockquote]:my-2 [&_blockquote]:border-s-2 [&_blockquote]:border-current [&_blockquote]:ps-3 [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_h4]:font-semibold [&_h5]:font-semibold [&_h6]:font-semibold [&_hr]:my-2">
      <Markdown
        disallowedElements={["img"]}
        components={{
          a: ({ children, href }) =>
            href ? (
              <Link
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline text-inherit underline"
              >
                {children}
              </Link>
            ) : (
              children
            ),
        }}
      >
        {children}
      </Markdown>
    </div>
  );
}
