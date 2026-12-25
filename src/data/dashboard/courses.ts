// Course focus areas and which one relates to a resource topic. Plans and prices: src/components/courses/products.ts.
import {
  GOOGLE_FORM_URL, TRACK_META, WHATSAPP_URL,
  type CourseTrack, type Mentor,
} from "@/data/courses";
import type { ResourceCategory } from "@/lib/dashboard/types";

export { GOOGLE_FORM_URL, WHATSAPP_URL };
export type { CourseTrack, Mentor };

export const COURSE_TRACKS = Object.keys(TRACK_META) as CourseTrack[];

export const isCourseTrack = (v: string): v is CourseTrack => v in TRACK_META;

export const formatIDR = (n: number) => `Rp ${n.toLocaleString("id-ID")}`;

// Which course genuinely relates to a resource topic. null = no honest match → no promotion.
export const CATEGORY_TO_TRACK: Record<ResourceCategory, CourseTrack | null> = {
  "English Speaking": "speaking",
  "English for Interviews": "work-abroad",
  "Workplace Communication": "work-abroad",
  "Academic English": "standardized-test",
  "Writing & Applications": "scholarship-essay",
  "Vocabulary & Grammar": "grammar",
  "Learning Strategies": null,
};

// Course shown on Home for a member's goals.
export function trackForGoals(direction: string | null, interests: string[]): CourseTrack {
  if (interests.includes("Scholarships") || interests.includes("University applications")) return "scholarship-essay";
  if (interests.includes("Academic English")) return "standardized-test";
  if (direction === "work") return "work-abroad";
  return "speaking";
}
