// Media rules for the Realtime-Database-only EMARNI plan.
// Supported: photos (compressed in the browser before saving) and short voice notes.
// Not supported: videos and arbitrary files. They are rejected with a clear message
// instead of producing a failed upload. Actual saving happens in firebase.saveMediaRecord.
import { MEDIA_LIMITS } from "./firebase.js";

export const LIMITS = {
  // Binary byte caps; images are compressed to the RTDB-safe cap before saving.
  audio: Math.round(MEDIA_LIMITS.audioMaxBytes / 1024) // KB
};
export const KIND_LABEL = { image: "Photo", video: "Video", audio: "Voice note", file: "File" };

const MIME = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  "3gp": "video/3gpp",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  ogg: "audio/ogg",
  opus: "audio/ogg"
};

const extOf = name => String(name || "").toLowerCase().split(".").pop();

// "image", "video", "audio", or "file", decided from the type or, if empty, the extension.
export function kindOf(file) {
  const type = file.type || MIME[extOf(file.name)] || "";
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  return "file";
}

// Gives the file a real MIME type when the browser left it empty.
function withType(file) {
  if (file.type) return file;
  const type = MIME[extOf(file.name)];
  return type ? new File([file], file.name, { type }) : file;
}

export function checkSize(file, kind) {
  if (kind === "audio" && file.size > MEDIA_LIMITS.audioMaxBytes) {
    throw new Error("Voice note is too long for the database. Record about 30 seconds or less and try again.");
  }
}

// Videos and files cannot be stored in the Realtime Database; fail early with a clear reason.
export function assertSupported(kind) {
  if (kind === "video") {
    throw new Error("Videos are not supported on this database-only plan. Share a photo or a short voice note instead.");
  }
  if (kind === "file") {
    throw new Error("Files are not supported here. Share a photo or a short voice note instead.");
  }
}

// Returns { file, kind } after validation. Compression happens in firebase.saveMediaRecord.
export async function prepareUpload(file, kind) {
  const out = withType(file);
  assertSupported(kind);
  checkSize(out, kind);
  return { file: out, kind };
}
