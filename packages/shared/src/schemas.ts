import { z } from "zod";
import { PAGE_ERRORS } from "./errors.ts";

export const FORMATS = ["pdf", "epub"] as const;
export const formatSchema = z.enum(FORMATS);
export type Format = z.infer<typeof formatSchema>;

export const CONVERSION_STATES = [
  "queued",
  "running",
  "completed",
  "failed",
  "cancelled",
  "expired",
] as const;
export type ConversionState = (typeof CONVERSION_STATES)[number];

export const STEPS = ["opening", "building_pdf", "building_epub"] as const;
export const stepSchema = z.enum(STEPS);
export type Step = z.infer<typeof stepSchema>;

export const TITLE_MAX = 300;

/** CNV-02, CNV-03, CNV-04. */
export const optionsSchema = z.strictObject({
  title: z.string().trim().max(TITLE_MAX),
  layout: z.enum(["clean", "original"]),
  pageSize: z.enum(["A4", "Letter"]),
  orientation: z.enum(["portrait", "landscape"]),
  images: z.boolean(),
});
export type ConversionOptions = z.infer<typeof optionsSchema>;

export const createConversionSchema = z.strictObject({
  checkId: z.uuid(),
  formats: z.array(formatSchema).min(1).max(2),
  options: optionsSchema,
  /** Page addresses in the order of the file (MUL-02). */
  pages: z.array(z.string().max(2048)).min(1).max(500),
  rightsConfirmed: z.boolean(),
});
export type CreateConversion = z.infer<typeof createConversionSchema>;

const pageError = z.enum(PAGE_ERRORS);
const address = z.string().max(4096);

export const jobKindSchema = z.enum(["check", "convert"]);
export type JobKind = z.infer<typeof jobKindSchema>;

const jobBase = {
  id: z.uuid(),
  token: z.string(),
  pageTimeoutSeconds: z.number(),
  jobTimeoutSeconds: z.number(),
};

/** What a converter container receives when it claims work. */
export const jobSchema = z.discriminatedUnion("kind", [
  z.object({ ...jobBase, kind: z.literal("check"), address }),
  z.object({
    ...jobBase,
    kind: z.literal("convert"),
    formats: z.array(formatSchema),
    options: optionsSchema,
    pages: z.array(z.object({ address, position: z.number() })),
    maxFileMb: z.number(),
  }),
]);
export type Job = z.infer<typeof jobSchema>;
export type CheckJob = Extract<Job, { kind: "check" }>;
export type ConvertJob = Extract<Job, { kind: "convert" }>;

// Everything below comes from the converter and is treated as hostile.

const cut = (max: number) => z.string().transform((text) => text.slice(0, max));

export const checkResultSchema = z.strictObject({
  finalAddress: address,
  title: cut(TITLE_MAX),
  lang: cut(35),
  dir: z.enum(["ltr", "rtl"]),
  links: z.array(z.strictObject({ address, text: cut(200) })).max(500),
});
export type CheckResult = z.infer<typeof checkResultSchema>;

export const progressSchema = z.strictObject({
  step: stepSchema,
  pagesDone: z.number().int().min(0).max(1000),
  /** Sent when a page has opened, so its final address can be checked. */
  opened: z.strictObject({ position: z.number().int().min(0), address }).optional(),
});
export type Progress = z.infer<typeof progressSchema>;
export type ProgressReply = { stop: boolean; allowed: boolean };

export const NOTES = ["whole_page_used", "images_skipped"] as const;

export const pageResultSchema = z.strictObject({
  position: z.number().int().min(0),
  errorCode: pageError.nullable(),
});

export const finishSchema = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("checked"), check: checkResultSchema }),
  z.strictObject({
    result: z.literal("converted"),
    title: cut(TITLE_MAX),
    notes: z.array(z.enum(NOTES)).max(10),
    pages: z.array(pageResultSchema).max(1000),
  }),
  z.strictObject({
    result: z.literal("failed"),
    errorCode: pageError,
    pages: z.array(pageResultSchema).max(1000),
  }),
]);
export type Finish = z.infer<typeof finishSchema>;
