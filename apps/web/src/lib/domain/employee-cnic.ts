import { formatEmployeeCnic } from "../../../../api/src/shared/domain/employee-cnic";

export { formatEmployeeCnic };

export function editEmployeeCnic(previous: string, input: string, caret: number, inputType: string) {
  let digits = input.replace(/\D/g, "");
  let digitCaret = input.slice(0, caret).replace(/\D/g, "").length;
  const backward = inputType === "deleteContentBackward";
  const forward = inputType === "deleteContentForward";

  // When the browser removes a generated hyphen, remove the adjacent digit in that direction.
  if ((backward || forward) && digits === previous && input.length < formatEmployeeCnic(previous).length) {
    const index = backward ? digitCaret - 1 : digitCaret;
    if (index >= 0 && index < digits.length) {
      digits = digits.slice(0, index) + digits.slice(index + 1);
      digitCaret = index;
    }
  }

  // Discard excess inserted digits at the caret so an insertion never drops the existing suffix.
  if (digits.length > 13) {
    const start = Math.max(0, digitCaret - (digits.length - 13));
    digits = (digits.slice(0, start) + digits.slice(digitCaret)).slice(0, 13);
    digitCaret = start;
  }
  const formatted = formatEmployeeCnic(digits);
  const separators = Number(digitCaret >= 5 && digits.length >= 5) + Number(digitCaret >= 12 && digits.length >= 12);
  return { digits, formatted, caret: digitCaret + separators };
}
