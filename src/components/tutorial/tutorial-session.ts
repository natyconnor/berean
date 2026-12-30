import {
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
} from "@/lib/browser-storage";

const ACTIVE_TUTORIAL_TOUR_KEY = "bible-notes-active-tutorial-tour";

export type TutorialTourName = "main" | "search" | "focusMode";

export function readActiveTutorialTour(): TutorialTourName | null {
  const value = readStorageItem("session", ACTIVE_TUTORIAL_TOUR_KEY);
  return value === "main" || value === "search" ? value : null;
}

export function writeActiveTutorialTour(tour: TutorialTourName | null) {
  if (tour === "focusMode") return;
  if (tour) {
    writeStorageItem("session", ACTIVE_TUTORIAL_TOUR_KEY, tour);
  } else {
    removeStorageItem("session", ACTIVE_TUTORIAL_TOUR_KEY);
  }
}
