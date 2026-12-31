import "server-only";
import { failConversion } from "../data/jobs.ts";
import { addToCounter } from "../data/limits.ts";
import * as data from "../data/maintenance.ts";
import { env } from "../env.ts";
import { sendEmail } from "../integrations/email.ts";
import { SMS_COUNTER } from "../integrations/sms.ts";
import { removeFile } from "../integrations/storage.ts";
import { log, logError } from "../log.ts";

const MINUTE_MS = 60_000;

async function recover(): Promise<void> {
  for (const id of await data.recoverJobs()) await failConversion(id, "INTERNAL_ERROR");
  // The converter stops itself at the limit. This catches one that did not.
  for (const id of await data.jobsRunningOver(env().JOB_TIMEOUT_SECONDS + 60)) await failConversion(id, "TOO_SLOW");
  await data.failLostChecks();
}

async function removeFiles(): Promise<void> {
  const failed: string[] = [];
  for (const key of await data.filesToRemove()) {
    try {
      await removeFile(key);
      await data.fileRemoved(key);
    } catch {
      failed.push(key);
    }
  }
  await data.fileNotRemoved(failed);
  if (failed.length) log("warn", "file_removal_failed", { count: failed.length });
}

/** NFR-11. A counter keeps each alert to one email an hour. */
async function alertOwner(): Promise<void> {
  const once = async (name: string, subject: string, text: string) => {
    if ((await addToCounter(`alert:${name}`, 3600)).count === 1) await sendEmail(env().OWNER_ALERT_EMAIL, subject, text);
  };
  const { finished, succeeded } = await data.lastHour();
  if (finished >= 20 && succeeded / finished < 0.8) {
    const rate = Math.round((succeeded / finished) * 100);
    await once("success", "Conversions are failing", `${succeeded} of ${finished} conversions succeeded in the last hour (${rate}%). Open the admin overview to see the reasons.`);
  }
  const sent = await data.counterValue(SMS_COUNTER);
  if (sent >= env().SMS_DAILY_CAP * 0.8) {
    await once("sms", "Text messages are near the daily cap", `${sent} of ${env().SMS_DAILY_CAP} text messages have been sent today. Sending stops at the cap.`);
  }
}

/** One round of the tasks in architecture 4.3. A failing task does not stop the others. */
export async function runMaintenance(): Promise<void> {
  const tasks = { recover, expire: data.expireFiles, removeFiles, cleanUp: data.cleanUp, alertOwner };
  await data.withMaintenanceLock(async () => {
    for (const [name, task] of Object.entries(tasks)) {
      await task().catch((error) => logError(`maintenance_${name}`, error));
    }
  });
}

export function startMaintenance(): void {
  const store = globalThis as { maintenance?: NodeJS.Timeout };
  if (store.maintenance) return;
  store.maintenance = setInterval(() => void runMaintenance().catch((error) => logError("maintenance", error)), MINUTE_MS);
}
