import { lookup } from "node:dns/promises";
import { isPublicIp, literalIp } from "@app/shared";

export class Refused extends Error {}

export type Rules = {
  /** Hosts that must never be reached, such as the app's own domain. */
  deniedHosts: ReadonlySet<string>;
  /** Test pages on a private network. Always empty in production. */
  privateTestHosts: ReadonlySet<string>;
};

/**
 * SEC-18: resolves a host once and returns the checked address. The caller must
 * connect to exactly this address, so a name cannot change after the check.
 */
export async function resolvePublic(host: string, port: number, rules: Rules, resolve = lookup): Promise<string> {
  if (port !== 80 && port !== 443) throw new Refused("port");
  const name = host.toLowerCase().replace(/\.$/, "");
  if (rules.deniedHosts.has(name)) throw new Refused("denied host");

  // The URL parser turns decimal, octal and hexadecimal forms into a normal address.
  if (!URL.canParse(`http://${name}/`)) throw new Refused("host");
  const normal = new URL(`http://${name}/`).hostname;
  const literal = literalIp(normal);
  const addresses = literal ? [literal] : (await resolve(normal, { all: true })).map((found) => found.address);
  if (addresses.length === 0) throw new Error("no address");
  if (!rules.privateTestHosts.has(name) && !addresses.every(isPublicIp)) throw new Refused("address range");
  if (addresses.some((address) => rules.deniedHosts.has(address))) throw new Refused("denied address");
  return addresses.find((address) => !address.includes(":")) ?? addresses[0]!;
}
