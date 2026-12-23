import { readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { antigravity } from "@the-hive/antigravity";

/** Where Antigravity's own program leaves the pictures it makes. */
export const antigravityPictures = () =>
  join(homedir(), ".gemini", "antigravity-cli", "brain");

/** The task for the agent. The person's words come last, as they are. */
export const imagePrompt = (
  words: string,
  pictures: string[],
  change: boolean,
) =>
  [
    "Use your built-in image generation tool exactly once to make one picture, then stop.",
    pictures.length &&
      `Pass these files of the current folder to the tool: ${pictures.join(", ")}. Use them the way the words below ask.`,
    change &&
      `Start from ${pictures[0]}. Change only what is asked and keep the rest of it the same.`,
    "Do not copy or move the result, write files, run commands or use the web.",
    "If the tool is missing or fails, stop and reply with its exact error.",
    `\nThe picture:\n${words}`,
  ]
    .filter(Boolean)
    .join("\n");

/** The model only passes the words on, so the smallest one will do. */
export const smallModel = (stdout: string | null) =>
  antigravity.modelList!.parse(stdout ?? "").find((m) => /-low$/.test(m.id))
    ?.id ?? null;

/** Size of a whole JPEG or PNG. Null: another kind of file, or a broken one. */
export function pictureInfo(data: Buffer) {
  if (
    data.length >= 45 &&
    data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
  )
    return data.subarray(-8, -4).toString("latin1") === "IEND"
      ? {
          extension: "png",
          width: data.readUInt32BE(16),
          height: data.readUInt32BE(20),
        }
      : null;
  if (data.length < 4 || data.readUInt16BE(0) !== 0xffd8) return null;
  // Some programs add a few empty bytes after the end mark.
  if (!data.subarray(-32).includes(Buffer.from([0xff, 0xd9]))) return null;
  for (let at = 2; at + 9 < data.length;) {
    if (data[at] !== 0xff) return null;
    const mark = data[at + 1]!;
    // The frame headers, without the three other tables of that range.
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark))
      return {
        extension: "jpg",
        width: data.readUInt16BE(at + 7),
        height: data.readUInt16BE(at + 5),
      };
    at += mark === 0xff ? 1 : 2 + data.readUInt16BE(at + 2);
  }
  return null;
}

/** The newest picture of one conversation. */
export function newestPicture(root: string, conversation: string) {
  if (!/^[0-9a-f-]{36}$/.test(conversation)) return null;
  const folder = join(root, conversation);
  try {
    return (
      readdirSync(folder, { withFileTypes: true })
        .filter((x) => x.isFile() && /\.(png|jpe?g)$/i.test(x.name))
        .map((x) => join(folder, x.name))
        .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0] ?? null
    );
  } catch {
    return null;
  }
}
