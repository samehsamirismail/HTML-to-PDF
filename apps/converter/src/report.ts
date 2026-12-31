import { setTimeout as sleep } from "node:timers/promises";
import type { Finish, Format, Job, PageError, ProgressReply, Step } from "@app/shared";

/** A page or job that failed for a reason the user can be told (PRD 12.2). */
export class PageFailure extends Error {
  readonly code: PageError;
  constructor(code: PageError) {
    super(code);
    this.code = code;
  }
}

/** The job was cancelled, deleted or taken away. There is nobody left to report to. */
export class Stopped extends Error {}

const RETRY_FOR_MS = 120_000;
const HEARTBEAT_MS = 10_000;

export class Reporter {
  #job: Job;
  #api: string;
  #state: { step: Step; pagesDone: number } = { step: "opening", pagesDone: 0 };
  #timer?: NodeJS.Timeout;

  constructor(job: Job, api: string) {
    this.#job = job;
    this.#api = api;
  }

  /** Tells the app this job is alive. `onStop` runs when the app no longer wants the result. */
  startHeartbeat(onStop: () => void): void {
    this.#timer = setInterval(() => {
      this.#progress().catch((error) => {
        if (error instanceof Stopped) onStop();
      });
    }, HEARTBEAT_MS);
  }

  async step(step: Step, pagesDone = this.#state.pagesDone): Promise<void> {
    this.#state = { step, pagesDone };
    await this.#progress();
  }

  /** URL-05: asks whether the address a page ended on is still allowed. */
  async opened(position: number, address: string): Promise<boolean> {
    return (await this.#progress({ position, address })).allowed;
  }

  async #progress(opened?: { position: number; address: string }): Promise<ProgressReply> {
    const response = await this.#send("progress", "POST", JSON.stringify({ ...this.#state, ...(opened && { opened }) }));
    const reply = (await response.json()) as ProgressReply;
    if (reply.stop) throw new Stopped();
    return reply;
  }

  async upload(format: Format, bytes: Uint8Array): Promise<void> {
    await this.#send(`files/${format}`, "PUT", bytes);
  }

  async finish(result: Finish): Promise<void> {
    clearInterval(this.#timer);
    await this.#send("finish", "POST", JSON.stringify(result));
  }

  /** Keeps trying for 2 minutes, so a restart of the web app does not lose the job. */
  async #send(path: string, method: string, body: string | Uint8Array): Promise<Response> {
    const end = Date.now() + RETRY_FOR_MS;
    for (;;) {
      let status = 0;
      try {
        const response = await fetch(`${this.#api}/api/internal/jobs/${this.#job.id}/${path}`, {
          method,
          headers: {
            authorization: `Bearer ${this.#job.token}`,
            "content-type": typeof body === "string" ? "application/json" : "application/octet-stream",
          },
          body: body as BodyInit,
          signal: AbortSignal.timeout(180_000),
        });
        if (response.ok) return response;
        status = response.status;
      } catch {
        // Network failure: try again below.
      }
      if (status === 404) throw new Stopped();
      if (status === 413) throw new PageFailure("FILE_TOO_LARGE");
      if ((status >= 400 && status < 500) || Date.now() > end) throw new Error(`The app refused ${path}: ${status}`);
      await sleep(2_000);
    }
  }
}
