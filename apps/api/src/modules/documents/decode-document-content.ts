import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";

/** Buffer.from is deliberately permissive; reject corrupt encoding before storing it. */
export function decodeDocumentContent(encoded: string): Buffer {
  const buffer = Buffer.from(encoded, "base64");
  if (!encoded || buffer.length === 0 || buffer.toString("base64") !== encoded) {
    throw new AppError(ErrorCodes.BAD_REQUEST, "Invalid base64 content; upload the file again", 400);
  }
  return buffer;
}
