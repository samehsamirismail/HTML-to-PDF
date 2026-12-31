import { call } from "./api.ts";

/** Asks for a link that works for 60 seconds, then lets the browser save the file (FIL-05). */
export async function download(fileId: string): Promise<void> {
  const { url } = await call<{ url: string }>(`/api/files/${fileId}/link`, { method: "POST", body: {} });
  const link = document.createElement("a");
  link.href = url;
  link.rel = "noreferrer";
  document.body.append(link);
  link.click();
  link.remove();
}
