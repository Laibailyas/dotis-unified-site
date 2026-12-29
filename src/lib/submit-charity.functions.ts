import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const SubmissionSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email().max(180),
  charityName: z.string().min(1).max(160),
  website: z.string().max(200).optional().default(""),
  instagram: z.string().max(200).optional().default(""),
  x: z.string().max(200).optional().default(""),
  tiktok: z.string().max(200).optional().default(""),
  country: z.string().min(1).max(80),
  category: z.string().min(1).max(80),
  message: z.string().max(1200).optional().default(""),
  terms: z.literal(true),
});

export const submitCharity = createServerFn({ method: "POST" })
  .validator((input: unknown) => SubmissionSchema.parse(input))
  .handler(async ({ data }) => {
    const origin = import.meta.env["VITE_DOTIS_API_ORIGIN"];
    if (!origin) throw new Error("Submission service unavailable");
    const response = await fetch(new URL("/api/landing", origin), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!response.ok) throw new Error("Submission failed");
    return { ok: true as const, delivered: true as const };
  });
