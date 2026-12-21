import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border text-sm font-semibold whitespace-nowrap transition-colors disabled:pointer-events-none disabled:border-muted disabled:bg-muted disabled:text-muted-foreground [&_svg]:size-4",
  {
    variants: {
      variant: {
        primary: "border-primary bg-primary text-primary-foreground hover:bg-primary-hover",
        secondary: "border-input bg-card text-foreground hover:bg-background",
        danger: "border-destructive bg-destructive text-white hover:bg-danger",
        "danger-outline": "border-danger-border bg-card text-danger hover:bg-danger-fill",
        ghost: "border-transparent bg-transparent text-foreground hover:bg-muted",
        link: "h-auto border-transparent p-0 text-primary hover:text-primary-hover",
      },
      size: {
        md: "h-10 px-4",
        lg: "h-11 px-4",
        sm: "h-8 rounded-md px-3 text-[13px]",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Render the child element (a Link, say) with button styles instead. */
    asChild?: boolean;
    /** Disables the button and says what it is doing, e.g. "Paying...". */
    loading?: boolean;
    loadingText?: string;
  };

export function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  loadingText,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot.Root : "button";
  return (
    <Component
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <>
          <Loader2 className="animate-spin" aria-hidden="true" />
          {loadingText ?? children}
        </>
      ) : (
        children
      )}
    </Component>
  );
}
