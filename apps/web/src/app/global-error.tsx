"use client";
import messages from "../../messages/en.json";

/** Shown only when the layout itself fails, so it uses nothing else from the app. */
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <main>
          <h1>{messages.missing.error}</h1>
          <button type="button" onClick={reset}>
            {messages.common.tryAgain}
          </button>
        </main>
      </body>
    </html>
  );
}
