"use client";

import { useRouter } from "next/navigation";
import { openNewFile } from "@/lib/engine/store";
import { FileDrop } from "./file-drop";

/** Opens a file in this tab and makes a workspace for it. The page changes, the database with the rows stays. */
export function OpenNewFile() {
  const router = useRouter();
  return (
    <FileDrop title="Open your own data" onFile={async (file) => router.push(`/dashboard/workspaces/${await openNewFile(file)}?view=data`)}>
      CSV, Excel, Parquet or JSON, with the variable names in the first row. The file is read in this browser and never uploaded.
    </FileDrop>
  );
}
