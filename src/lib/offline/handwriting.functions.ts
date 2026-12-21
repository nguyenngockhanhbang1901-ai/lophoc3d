// Server relay for reading handwritten marks. The teacher's Gemini key is used for this request
// only: never stored, returned or logged.
import { createServerFn } from "@tanstack/react-start";
import { requireOwner } from "@/lib/owner-middleware";
import { handwritingInput, requestHandwriting, type HandwritingResult } from "./handwriting";

export const readHandwrittenMarks = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((input: unknown) => handwritingInput.parse(input))
  .handler(({ data }): Promise<HandwritingResult> => requestHandwriting(data.apiKey, data.images));
