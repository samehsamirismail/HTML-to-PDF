import type { CheckResult, ConversionOptions, ConversionState, Format, PageError, Step } from "@app/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at("created_at").notNull().defaultNow();
const updatedAt = () => at("updated_at").notNull().defaultNow();

// Tables read and written by Better Auth. Property names must match its field names.

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  phoneNumber: text("phone_number").unique(),
  phoneNumberVerified: boolean("phone_number_verified").notNull().default(false),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  role: text("role").$type<"user" | "admin">().notNull().default("user"),
  status: text("status").$type<"active" | "suspended">().notNull().default("active"),
  lastSignInAt: at("last_sign_in_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

const owner = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: owner(),
    /** Token columns exist because the library expects them. They stay empty (DAT-05). */
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: at("access_token_expires_at"),
    refreshTokenExpiresAt: at("refresh_token_expires_at"),
    scope: text("scope"),
    /** Argon2id hash (SEC-15). */
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("account_provider").on(table.providerId, table.accountId),
    index("account_user").on(table.userId),
  ],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    /** SHA-256 of the session token. The token itself is only in the cookie. */
    token: text("token").notNull().unique(),
    userId: owner(),
    expiresAt: at("expires_at").notNull(),
    lastUsedAt: at("last_used_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("session_user").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: at("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("verification_identifier").on(table.identifier)],
);

export const twoFactor = pgTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    userId: owner(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    verified: boolean("verified").notNull().default(true),
    failedVerificationCount: integer("failed_verification_count").notNull().default(0),
    lockedUntil: at("locked_until"),
  },
  (table) => [index("two_factor_user").on(table.userId)],
);

// Tables of the app.

/** One-time codes for email and mobile (AUTH-06). */
export const oneTimeCode = pgTable(
  "one_time_code",
  {
    purpose: text("purpose").notNull(),
    /** Keyed hash of the email address or mobile number. */
    destinationHash: text("destination_hash").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    usedAt: at("used_at"),
    expiresAt: at("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.purpose, table.destinationHash] })],
);

export const addressCheck = pgTable(
  "address_check",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: owner(),
    address: text("address").notNull(),
    status: text("status").$type<"queued" | "running" | "completed" | "failed">().notNull().default("queued"),
    result: jsonb("result").$type<CheckResult>(),
    errorCode: text("error_code").$type<PageError>(),
    jobTokenHash: text("job_token_hash"),
    heartbeatAt: at("heartbeat_at"),
    createdAt: createdAt(),
  },
  (table) => [
    index("address_check_queue").on(table.createdAt).where(sql`status = 'queued'`),
    index("address_check_user").on(table.userId),
  ],
);

export type ConversionNotes = { kinds: string[]; skipped: { address: string; code: PageError }[] };

export const conversion = pgTable(
  "conversion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: owner(),
    sourceAddress: text("source_address").notNull(),
    siteDomain: text("site_domain").notNull(),
    title: text("title").notNull().default(""),
    pageDir: text("page_dir").$type<"ltr" | "rtl">().notNull().default("ltr"),
    formats: text("formats").array().$type<Format[]>().notNull(),
    options: jsonb("options").$type<ConversionOptions>().notNull(),
    status: text("status").$type<ConversionState>().notNull().default("queued"),
    step: text("step").$type<Step>(),
    pagesTotal: integer("pages_total").notNull(),
    pagesDone: integer("pages_done").notNull().default(0),
    errorCode: text("error_code").$type<PageError>(),
    notes: jsonb("notes").$type<ConversionNotes>().notNull().default({ kinds: [], skipped: [] }),
    attempts: integer("attempts").notNull().default(0),
    jobTokenHash: text("job_token_hash"),
    heartbeatAt: at("heartbeat_at"),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: createdAt(),
    queuedAt: at("queued_at").notNull().defaultNow(),
    startedAt: at("started_at"),
    finishedAt: at("finished_at"),
    expiresAt: at("expires_at"),
  },
  (table) => [
    index("conversion_queue").on(table.queuedAt).where(sql`status = 'queued'`),
    index("conversion_owner").on(table.userId, table.createdAt.desc()),
    uniqueIndex("conversion_once").on(table.userId, table.idempotencyKey),
    index("conversion_expiry").on(table.expiresAt).where(sql`status = 'completed'`),
  ],
);

export const conversionPage = pgTable(
  "conversion_page",
  {
    conversionId: uuid("conversion_id")
      .notNull()
      .references(() => conversion.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    address: text("address").notNull(),
    status: text("status").$type<"waiting" | "done" | "skipped">().notNull().default("waiting"),
    errorCode: text("error_code").$type<PageError>(),
  },
  (table) => [primaryKey({ columns: [table.conversionId, table.position] })],
);

export const outputFile = pgTable(
  "output_file",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversionId: uuid("conversion_id")
      .notNull()
      .references(() => conversion.id, { onDelete: "cascade" }),
    format: text("format").$type<Format>().notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    storageKey: text("storage_key").notNull(),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex("output_file_format").on(table.conversionId, table.format)],
);

/** Separate from conversion, so deleting an entry does not give a conversion back. */
export const quotaUse = pgTable(
  "quota_use",
  { conversionId: uuid("conversion_id").primaryKey(), userId: owner(), usedAt: at("used_at").notNull().defaultNow() },
  (table) => [index("quota_recent").on(table.userId, table.usedAt)],
);

export const termsAcceptance = pgTable(
  "terms_acceptance",
  { userId: owner(), termsVersion: text("terms_version").notNull(), acceptedAt: at("accepted_at").notNull().defaultNow() },
  (table) => [primaryKey({ columns: [table.userId, table.termsVersion] })],
);

export const blockedSite = pgTable("blocked_site", {
  id: uuid("id").primaryKey().defaultRandom(),
  domain: text("domain").notNull().unique(),
  reason: text("reason").notNull(),
  adminId: text("admin_id").notNull(),
  createdAt: createdAt(),
});

/** The app may insert and read, never change (ADM-05). Rights are set in the migrations. */
export const activityLog = pgTable(
  "activity_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    targetId: text("target_id").notNull(),
    result: text("result").notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("activity_log_date").on(table.createdAt.desc())],
);

export const rateLimit = pgTable(
  "rate_limit",
  {
    key: text("key").notNull(),
    windowStart: at("window_start").notNull(),
    count: integer("count").notNull(),
    expiresAt: at("expires_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.key, table.windowStart] })],
);

/** Files to remove from the bucket. Written with the change that made them unwanted. */
export const fileDeletion = pgTable("file_deletion", {
  storageKey: text("storage_key").primaryKey(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: createdAt(),
});
