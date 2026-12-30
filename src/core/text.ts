/** Control characters, invisible characters and text direction marks. */
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;

/** Makes characters visible that could make stored text look like something else. */
export const visible = (text: string): string =>
  text.replace(INVISIBLE, (char) =>
    char === "\n" ? "\\n" : char === "\t" ? "\\t"
      : `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);

export type Path = (string | number)[];

export const formatPath = (path: Path): string =>
  path
    .map((part, index) =>
      typeof part === "number" ? `[${part}]`
        : /^[A-Za-z_$][\w$]*$/.test(part) ? `${index ? "." : ""}${part}`
          : `[${JSON.stringify(part)}]`)
    .join("");

export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;
