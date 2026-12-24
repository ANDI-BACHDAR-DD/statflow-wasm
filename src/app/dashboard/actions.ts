"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import type { FormState } from "@/lib/form";
import { newWorkspace, workspaceContent } from "@/lib/workspace-input";
import { createFromDataset, createWorkspace, deleteWorkspace, renameWorkspace, saveContent } from "@/lib/workspaces";

export async function openDataset(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireMember();
  const slug = z.string().max(60).safeParse(form.get("slug"));
  let id: string;
  try {
    id = await createFromDataset(user, slug.data ?? "");
  } catch (error) {
    if (error instanceof AppError) return { error: error.message };
    throw error;
  }
  redirect(`/dashboard/workspaces/${id}?view=data`);
}

export async function removeWorkspace(form: FormData): Promise<void> {
  const { user } = await requireMember();
  const id = z.uuid().safeParse(form.get("id"));
  if (id.success) await deleteWorkspace(user, id.data);
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

type Saved<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const REFUSED = { ok: false, error: "This could not be saved. Reload the page and try again." } as const;

/** Called by the studio with a codebook and steps. Rows of the dataset are not accepted: see workspace-input.ts. */
export async function createWorkspaceFromFile(input: unknown): Promise<Saved<{ id: string }>> {
  const { user } = await requireMember();
  const parsed = newWorkspace.safeParse(input);
  if (!parsed.success) return REFUSED;
  try {
    return { ok: true, id: await createWorkspace(user, parsed.data) };
  } catch (error) {
    if (error instanceof AppError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function saveWorkspace(id: unknown, input: unknown): Promise<Saved> {
  const { user } = await requireMember();
  const [key, parsed] = [z.uuid().safeParse(id), workspaceContent.safeParse(input)];
  if (!key.success || !parsed.success) return REFUSED;
  if (!(await saveContent(user, key.data, parsed.data))) return { ok: false, error: "This workspace no longer exists, or it is a sample." };
  // Otherwise the back button would bring up the steps as they were before.
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

export async function renameTo(id: unknown, title: unknown): Promise<Saved> {
  const { user } = await requireMember();
  const [key, parsed] = [z.uuid().safeParse(id), z.string().trim().min(2).max(120).safeParse(title)];
  if (!key.success) return REFUSED;
  if (!parsed.success) return { ok: false, error: "A title has between 2 and 120 characters." };
  if (!(await renameWorkspace(user, key.data, parsed.data))) return REFUSED;
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}
