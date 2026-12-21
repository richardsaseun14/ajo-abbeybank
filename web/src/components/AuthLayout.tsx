import type { ReactNode } from "react";
import { Wordmark } from "./Wordmark";

/** The plain white page around the log in and register forms. */
export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen justify-center bg-card px-4 py-12 sm:px-12 sm:py-[72px]">
      <div className="flex w-full max-w-[360px] flex-col gap-7">
        <Wordmark />
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em]">{title}</h1>
        {children}
      </div>
    </main>
  );
}
