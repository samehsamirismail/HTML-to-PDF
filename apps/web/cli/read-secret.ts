/** Reads one line without showing it. Accepts piped input for automated setup. */
export async function readSecret(question: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) {
    let text = "";
    for await (const chunk of stdin) text += chunk;
    return text.split(/\r?\n/)[0]!;
  }
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  let answer = "";
  for await (const chunk of stdin) {
    for (const key of chunk as unknown as string) {
      if (key === "\u0003") process.exit(130);
      if (key === "\r" || key === "\n") {
        stdin.setRawMode(false);
        stdout.write("\n");
        return answer;
      }
      answer = key === "\u007f" ? answer.slice(0, -1) : answer + key;
    }
  }
  return answer;
}
