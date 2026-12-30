import { LIMITS } from "./limits.ts";
import {
  AREAS, byName, isOmitted, type Area, type Member, type Node, type Snapshot,
} from "./model.ts";

/** Names that mark a value as sensitive wherever they appear, also inside a longer word. */
const SENSITIVE_PART =
  /token|passw|passphrase|passcode|secret|credential|apikey|accesskey|privatekey|jwt|bearer|sessionid|csrf|xsrf|oauth|cardnumber|creditcard/;
/** Names that do so as a word of their own: "auth", but not "author". */
const SENSITIVE_WORDS = new Set([
  "auth", "authorization", "cookie", "cookies", "session", "sid", "pwd", "pin", "otp", "totp",
  "mfa", "saml", "sso", "nonce", "signature", "cvv", "cvc", "iban", "ssn", "email", "phone",
]);

export function isSensitiveName(name: string): boolean {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  return SENSITIVE_PART.test(words.join("")) || words.some((word) => SENSITIVE_WORDS.has(word));
}

// The upper bounds keep these patterns fast on long text without a match.
const JWT = /(?<![A-Za-z0-9])eyJ[\w-]{5,400}\.[\w-]{5,}(?:\.[\w-]*)*/;
const KNOWN_TOKEN =
  /\b(?:gh[oprsu]_\w{16,}|github_pat_\w{16,}|glpat-[\w-]{16,}|sk[-_][\w-]{16,}|pk_(?:live|test)_\w{8,}|xox[a-z]-[\w-]{10,}|AKIA[0-9A-Z]{12,}|AIza[\w-]{20,}|ya29\.[\w-]{10,})/;
const EMAIL = /[^\s@"'<>()[\]{},;:=/\\]{1,64}@[^\s@"'<>()[\]{},;:=/\\]{1,255}\.[a-z]{2,}/i;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
/** Long runs of letters and digits without spaces. Words are told apart in isRandom. */
const RUN = /[A-Za-z0-9+/_=~-]{24,}/;
const SCHEME = /\b(?:bearer|basic|digest)\s+[\w+/=.~-]{6,}/i;
const PRIVATE_KEY = /-----BEGIN [A-Z ]+-----/;
const ASSIGNMENT =
  /(?:token|passw(?:or)?d|pwd|secret|session(?:_?id)?|sid|api_?key|auth|signature|sig|code)["']?\s*[=:]\s*["']?[^\s&"']{4,}/i;
const URL_LOGIN = /\w:\/\/[^\s/:@]+:[^\s/@]+@/;

/** Letters mixed with digits in one piece. Paths, dates and hyphenated words have short pieces. */
const isRandom = (run: string) =>
  !UUID.test(run) &&
  run.split(/[/_~=-]/).some((piece) => piece.length >= 12 && (piece.match(/\d/g) ?? []).length >= 2);

function isCardNumber(text: string): boolean {
  const digits = text.replace(/[ -]/g, "");
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  [...digits].reverse().forEach((digit, index) => {
    const value = Number(digit) * (index % 2 ? 2 : 1);
    sum += value > 9 ? value - 9 : value;
  });
  return sum % 10 === 0;
}

export const isSensitiveText = (text: string): boolean =>
  [JWT, KNOWN_TOKEN, EMAIL, SCHEME, PRIVATE_KEY, ASSIGNMENT, URL_LOGIN].some((p) => p.test(text)) ||
  isCardNumber(text) ||
  (text.match(new RegExp(RUN, "g")) ?? []).some(isRandom);

/** Hides the parts of a key that identify a person or a session, and keeps the rest readable. */
export function sanitizeName(name: string): string {
  const all = (pattern: RegExp) => new RegExp(pattern.source, `${pattern.flags}g`);
  const result = name
    .slice(0, LIMITS.nameLength * 8)
    .replace(all(JWT), "[token]")
    .replace(all(KNOWN_TOKEN), "[token]")
    .replace(all(EMAIL), "[email]")
    .replace(all(UUID), "[uuid]")
    .replace(all(RUN), (run) => (isRandom(run) ? "[token]" : run))
    .replace(/\d{6,}/g, "[id]");
  return result.length > LIMITS.nameLength ? `${result.slice(0, LIMITS.nameLength - 1)}…` : result;
}

/** Names that became equal get a number, so no entry disappears. */
function sanitizeNames(members: Member[]): Member[] {
  const used = new Set<string>();
  return [...members]
    .sort(byName)
    .map((member) => {
      const base = sanitizeName(member.name);
      let name = base;
      for (let n = 2; used.has(name); n++) name = `${base} #${n}`;
      used.add(name);
      return { name, value: member.value };
    })
    .sort(byName);
}

function redactMember({ name, value }: Member): Member {
  // A boolean or null cannot be a credential, and "hasToken: false" is useful to see.
  const harmless = value.type === "boolean" || value.type === "null" || isOmitted(value);
  return {
    name,
    value: isSensitiveName(name) && !harmless
      ? { type: value.type, omitted: "sensitive" }
      : redactNode(value),
  };
}

function redactNode(node: Node): Node {
  if (isOmitted(node)) return node;
  switch (node.type) {
    case "object":
      return { type: "object", members: sanitizeNames(node.members.map(redactMember)) };
    case "array":
      return { type: "array", items: node.items.map(redactNode) };
    case "encoded":
      return { type: "encoded", value: redactNode(node.value) };
    case "string":
      return isSensitiveText(node.value) ? { type: "string", omitted: "sensitive" } : node;
    case "number":
      return isCardNumber(node.value) ? { type: "number", omitted: "sensitive" } : node;
    default:
      return node;
  }
}

/** Database metadata has no stored values. Only names in it can be sensitive. */
function redactMetadata(node: Node): Node {
  if (isOmitted(node)) return node;
  switch (node.type) {
    case "object":
      return {
        type: "object",
        members: sanitizeNames(
          node.members.map(({ name, value }) => ({ name, value: redactMetadata(value) })),
        ),
      };
    case "array":
      return { type: "array", items: node.items.map(redactMetadata) };
    case "string":
      return { type: "string", value: sanitizeName(node.value) };
    default:
      return node;
  }
}

const mapAreas = (snapshot: Snapshot, map: (area: Area, metadata: boolean) => Member[]): Snapshot => {
  const result = { ...snapshot };
  for (const name of AREAS) {
    result[name] = { ...snapshot[name], entries: map(snapshot[name], name === "indexedDB") };
  }
  return result;
};

/**
 * Removes everything that looks sensitive. It runs in the page, before a value is handed to the
 * panel, and again on every file that is opened.
 */
export const redactSnapshot = (snapshot: Snapshot): Snapshot =>
  mapAreas(snapshot, (area, metadata) =>
    sanitizeNames(
      metadata
        ? area.entries.map(({ name, value }) => ({ name, value: redactMetadata(value) }))
        : area.entries.map(redactMember),
    ),
  );

const PLAIN_WORDS = new Set(
  ("true false yes no on off none null undefined default auto system dark light enabled disabled " +
    "active inactive open closed visible hidden asc desc ascending descending left right top bottom " +
    "small medium large compact comfortable list grid table daily weekly monthly").split(" "),
);

/** Whether a value is certain to say nothing about a person. Everything else is uncertain. */
export function isHarmless(node: Node): boolean {
  if (node.type === "boolean" || node.type === "null" || isOmitted(node)) return true;
  if (node.type !== "string" && node.type !== "number") return false;
  return (
    node.value === "" ||
    /^-?\d{1,4}$/.test(node.value) ||
    /^v?\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(node.value) ||
    /^[a-z]{2}(?:-[A-Z]{2})?$/.test(node.value) ||
    PLAIN_WORDS.has(node.value.toLowerCase())
  );
}

/** Leaves out uncertain values and keeps the structure around them. */
export function sanitizeNode(node: Node): Node {
  if (isOmitted(node)) return node;
  switch (node.type) {
    case "object":
      return {
        type: "object",
        members: node.members.map(({ name, value }) => ({ name, value: sanitizeNode(value) })),
      };
    case "array":
      return { type: "array", items: node.items.map(sanitizeNode) };
    case "encoded":
      return { type: "encoded", value: sanitizeNode(node.value) };
    default:
      return isHarmless(node) ? node : { type: node.type, omitted: "uncertain" };
  }
}

export const sanitizeSnapshot = (snapshot: Snapshot): Snapshot => ({
  ...mapAreas(snapshot, (area, metadata) =>
    metadata
      ? area.entries
      : area.entries.map(({ name, value }) => ({ name, value: sanitizeNode(value) })),
  ),
  values: "omitted",
});

/** The number of values that sanitizing leaves out. */
export function countUncertain(node: Node): number {
  if (isOmitted(node)) return 0;
  switch (node.type) {
    case "object":
      return node.members.reduce((sum, member) => sum + countUncertain(member.value), 0);
    case "array":
      return node.items.reduce((sum, item) => sum + countUncertain(item), 0);
    case "encoded":
      return countUncertain(node.value);
    default:
      return isHarmless(node) ? 0 : 1;
  }
}
