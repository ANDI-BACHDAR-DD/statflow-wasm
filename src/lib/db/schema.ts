import { boolean, integer, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Variable } from "../datasets/types";
import type { RecipeStep } from "../recipe";
import type { AssumptionCheck, Results } from "../stats/types";

// Mirrors supabase/migrations, which is the source of truth.
export const statflow = pgSchema("statflow");
const at = (name: string) => timestamp(name, { withTimezone: true });

export const profiles = statflow.table("profiles", {
  id: uuid("id").primaryKey(), email: text("email").notNull(), fullName: text("full_name").notNull(), institution: text("institution"),
  demoSeededAt: at("demo_seeded_at"), createdAt: at("created_at").notNull().defaultNow(),
});

export const workspaces = statflow.table("workspaces", {
  id: uuid("id").primaryKey().defaultRandom(), ownerId: uuid("owner_id").notNull(), title: text("title").notNull(), description: text("description"),
  datasetName: text("dataset_name").notNull(), datasetSlug: text("dataset_slug"), rowCount: integer("row_count").notNull(),
  variableSchema: jsonb("variable_schema").$type<Variable[]>().notNull(), cleaningRecipe: jsonb("cleaning_recipe").$type<RecipeStep[]>().notNull().default([]),
  isSample: boolean("is_sample").notNull().default(false), sessionKey: text("session_key"),
  createdAt: at("created_at").notNull().defaultNow(), updatedAt: at("updated_at").notNull().defaultNow(),
});

export const analysisRuns = statflow.table("analysis_runs", {
  id: uuid("id").primaryKey().defaultRandom(), workspaceId: uuid("workspace_id").notNull(), testType: text("test_type").notNull(), title: text("title").notNull(),
  parameters: jsonb("parameters").$type<Record<string, unknown>>().notNull(), assumptionChecks: jsonb("assumption_checks").$type<AssumptionCheck[]>().notNull(),
  statisticalResults: jsonb("statistical_results").$type<Results>().notNull(),
  apaNarrativeEn: text("apa_narrative_en").notNull(), apaNarrativeId: text("apa_narrative_id").notNull(), latexTable: text("latex_table").notNull(),
  reproduciblePython: text("reproducible_python").notNull(), reproducibleR: text("reproducible_r").notNull(), createdAt: at("created_at").notNull().defaultNow(),
});

export const sharedReports = statflow.table("shared_reports", {
  id: uuid("id").primaryKey().defaultRandom(), workspaceId: uuid("workspace_id").notNull(), shareToken: text("share_token").notNull(),
  isActive: boolean("is_active").notNull().default(true), expiresAt: at("expires_at"), createdAt: at("created_at").notNull().defaultNow(),
});
