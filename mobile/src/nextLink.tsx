import type { AnchorHTMLAttributes, ReactNode } from "react";

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  children?: ReactNode;
};

/** Minimal Next Link replacement for the standalone Android hash router. */
export default function Link({ href, children, ...props }: LinkProps) {
  const hashHref = href.startsWith("/") ? `#${href}` : href;
  return (
    <a href={hashHref} {...props}>
      {children}
    </a>
  );
}
