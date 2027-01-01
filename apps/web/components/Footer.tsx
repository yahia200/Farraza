import Link from "next/link";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { cacheLife } from "next/cache";
import { ButterByteLogo } from "@/components/logo/ButterByteLogo";
import { BUTTER_BYTE } from "@/lib/butter-byte";

/**
 * Site footer for the marketing pages. It renders outside <main>, so the
 * browser exposes it as the page's `contentinfo` landmark. Its <nav> has a
 * label so screen readers can tell it apart from the NavBar's.
 */
function Footer() {
  return (
    <footer className="p-4">
      <div className="relative overflow-hidden flex flex-col items-center justify-between p-8 pb-14 md:p-12 md:pb-[13vw] bg-primary-950 dark:bg-brand-accent text-primary-foreground dark:text-background rounded-4xl">
        <div className="flex flex-col gap-8 w-full max-w-400 md:flex-row md:justify-between">
          <div className="flex flex-col gap-2 h-full">
            <Link
              href="/"
              className="text-2xl font-bold hover:text-brand-accent dark:hover:text-primary transition-colors tracking-tight w-fit"
            >
              Farraza
            </Link>
            <p>The applicant tracking system for small teams.</p>
            <p className="text-sm text-background/70 hidden md:block">
              <small>
                © <CopyrightYear /> Farraza. All rights reserved.
              </small>
            </p>
          </div>

          <nav
            aria-label="Footer"
            className="flex flex-col gap-8 md:gap-18 md:flex-row"
          >
            <div>
              <h2 className="font-medium text-lg mb-1">Product</h2>
              <ul className="flex flex-col **:text-background **:p-0 **:h-auto">
                <li>
                  <Link
                    href="/#landing-steps-heading"
                    className={cn(buttonVariants({ variant: "link" }))}
                  >
                    How it works
                  </Link>
                </li>
                <li>
                  <Link
                    href="/dashboard"
                    className={cn(buttonVariants({ variant: "link" }))}
                  >
                    Dashboard
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h2 className="font-medium text-lg mb-1">Account</h2>
              <ul className="flex flex-col **:text-background **:p-0 **:h-auto">
                <li>
                  <Link
                    href="/sign-in"
                    className={cn(buttonVariants({ variant: "link" }))}
                  >
                    Sign in
                  </Link>
                </li>
                <li>
                  <Link
                    href="/sign-up"
                    className={cn(buttonVariants({ variant: "link" }))}
                  >
                    Create an account
                  </Link>
                </li>
              </ul>
            </div>
          </nav>
        </div>
        <p className="text-sm mt-8 text-primary-foreground/70 dark:text-background/70 block md:hidden">
          <small>
            © <CopyrightYear /> Farraza. All rights reserved.
          </small>
        </p>

        <p className="hidden md:block text-[20vw] font-extrabold leading-0 text-center text-brand-accent dark:text-primary absolute bottom-[0.125em] left-1/2 -translate-x-1/2 pointer-events-none select-none">
          farraza
        </p>

        <ButterByteCredit />
      </div>
    </footer>
  );
}

/**
 * "Made by Butter Byte". The logo is butter on the navy footer and zinc on the coral one of dark
 * mode. The colors are CSS variables, not the logo's `tone` prop, because the server doesn't know
 * the theme. `tuck` moves the logo while the link around it is hovered or focused.
 * From `md` to `xl` only the logo shows: the text would run into the big "farraza".
 */
function ButterByteCredit() {
  return (
    <a
      href={BUTTER_BYTE.url}
      target="_blank"
      rel="noopener"
      className={cn(
        "absolute right-6 bottom-3 flex items-center gap-1.5 py-1 text-xs text-primary-foreground/70 transition-colors hover:text-primary-foreground dark:text-background/70 dark:hover:text-background",
        "dark:[--logo-bite:var(--color-zinc-800)] dark:[--logo-butter:var(--color-zinc-950)]",
      )}
    >
      <ButterByteLogo motion="tuck" size={16} label="" />
      <span className="md:max-xl:sr-only">
        Made by <span className="font-medium">{BUTTER_BYTE.name}</span>
      </span>
    </a>
  );
}

async function CopyrightYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

export default Footer;
