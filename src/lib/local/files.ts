import { fail } from "@/lib/local/common";
import type { MaterialRow } from "@/lib/local/model";
import { removeFile, saveFile } from "@/lib/local/store";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_IMPORT_BYTES = 1024 * 1024;

export interface Upload {
  blob: Blob;
  name: string;
  bytes: Uint8Array;
}

/** Читает файл из multipart-запроса с проверкой размера. */
export async function readUpload(form: FormData | null, key: string, maxBytes: number): Promise<Upload> {
  const value = form?.get(key);
  if (!(value instanceof Blob)) fail(422, "VALIDATION_ERROR", "Файл не передан");
  if (value.size > maxBytes) fail(413, "FILE_TOO_LARGE", `Файл больше ${Math.round(maxBytes / 1024 / 1024)} МБ`);
  return {
    blob: value,
    name: value instanceof File ? value.name : "file",
    bytes: new Uint8Array(await value.arrayBuffer()),
  };
}

function randomToken(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

/** Прикрепляет PDF к материалу (проверяется сигнатура %PDF-, как в backend). */
export async function attachPdf(material: MaterialRow, form: FormData | null): Promise<void> {
  const upload = await readUpload(form, "file", MAX_UPLOAD_BYTES);
  if (new TextDecoder().decode(upload.bytes.slice(0, 5)) !== "%PDF-") fail(422, "INVALID_FILE", "Ожидается PDF-файл");

  const previous = material.file_key;
  const key = `${material.id}-${randomToken()}`;
  await saveFile(key, upload.blob);
  material.file_key = key;
  material.file_name = upload.name;
  material.mime_type = "application/pdf";
  if (previous) await removeFile(previous);
}
