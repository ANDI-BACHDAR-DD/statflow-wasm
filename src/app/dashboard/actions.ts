"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import type { FormState } from "@/lib/form";
import { createFromDataset, deleteWorkspace } from "@/lib/workspaces";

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
  redirect(`/dashboard/workspaces/${id}?view=variables`);
}

export async function removeWorkspace(form: FormData): Promise<void> {
  const { user } = await requireMember();
  const id = z.uuid().safeParse(form.get("id"));
  if (id.success) await deleteWorkspace(user, id.data);
  revalidatePath("/dashboard");
  redirect("/dashboard");
}
