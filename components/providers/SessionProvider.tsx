"use client";

import { SessionProvider as NextAuthSessionProvider } from "next-auth/react";

export function SessionProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextAuthSessionProvider
      refetchInterval={0} // Disable automatic refetching
      refetchOnWindowFocus={false} // Avoid a session request (and DB work) on every tab focus
    >
      {children}
    </NextAuthSessionProvider>
  );
}
