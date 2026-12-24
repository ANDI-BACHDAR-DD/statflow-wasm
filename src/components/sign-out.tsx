"use client";

import { logout } from "@/app/auth/actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { forgetAllFiles } from "@/lib/engine/files";

/** Also removes the files this browser kept, because the next person at this computer may be someone else. */
export const SignOut = () => <form action={async () => { await forgetAllFiles(); await logout(); }}><SubmitButton pendingText="Signing out" variant="outline" size="sm">Sign out</SubmitButton></form>;
