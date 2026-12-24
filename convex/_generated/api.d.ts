/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as crons from "../crons.js";
import type * as esv from "../esv.js";
import type * as feedback from "../feedback.js";
import type * as gospelParallels from "../gospelParallels.js";
import type * as highlights from "../highlights.js";
import type * as http from "../http.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_dayStamp from "../lib/dayStamp.js";
import type * as lib_deleteAccount from "../lib/deleteAccount.js";
import type * as lib_freezeScopePacks from "../lib/freezeScopePacks.js";
import type * as lib_heartList from "../lib/heartList.js";
import type * as lib_heldPassageAttempts from "../lib/heldPassageAttempts.js";
import type * as lib_heldVerseAttempts from "../lib/heldVerseAttempts.js";
import type * as lib_inMemoryBackfill from "../lib/inMemoryBackfill.js";
import type * as lib_memorize from "../lib/memorize.js";
import type * as lib_memoryHome from "../lib/memoryHome.js";
import type * as lib_noteContent from "../lib/noteContent.js";
import type * as lib_onboarding from "../lib/onboarding.js";
import type * as lib_packUpNext from "../lib/packUpNext.js";
import type * as lib_packs from "../lib/packs.js";
import type * as lib_passageCelebration from "../lib/passageCelebration.js";
import type * as lib_passageDue from "../lib/passageDue.js";
import type * as lib_passageMemory from "../lib/passageMemory.js";
import type * as lib_passageValues from "../lib/passageValues.js";
import type * as lib_practiceBackfill from "../lib/practiceBackfill.js";
import type * as lib_publicValues from "../lib/publicValues.js";
import type * as lib_reviewActivityDays from "../lib/reviewActivityDays.js";
import type * as lib_savedVerses from "../lib/savedVerses.js";
import type * as lib_seed_devSeedSupport from "../lib/seed/devSeedSupport.js";
import type * as lib_tags from "../lib/tags.js";
import type * as lib_tutorial from "../lib/tutorial.js";
import type * as lib_unifiedReview from "../lib/unifiedReview.js";
import type * as lib_verseMemory from "../lib/verseMemory.js";
import type * as lib_verseRefs from "../lib/verseRefs.js";
import type * as lib_yearInReview from "../lib/yearInReview.js";
import type * as lib_yearInReviewValues from "../lib/yearInReviewValues.js";
import type * as lib_yearStats from "../lib/yearStats.js";
import type * as memoryHome from "../memoryHome.js";
import type * as migrations from "../migrations.js";
import type * as noteDrafts from "../noteDrafts.js";
import type * as noteTransfer from "../noteTransfer.js";
import type * as noteVerseLinks from "../noteVerseLinks.js";
import type * as notes from "../notes.js";
import type * as onboarding from "../onboarding.js";
import type * as packs from "../packs.js";
import type * as passageMemory from "../passageMemory.js";
import type * as savedVerses from "../savedVerses.js";
import type * as seed from "../seed.js";
import type * as seedPreviewMemory from "../seedPreviewMemory.js";
import type * as serverClock from "../serverClock.js";
import type * as studySessions from "../studySessions.js";
import type * as tags from "../tags.js";
import type * as userSettings from "../userSettings.js";
import type * as users from "../users.js";
import type * as verseLinks from "../verseLinks.js";
import type * as verseMemory from "../verseMemory.js";
import type * as verseRefs from "../verseRefs.js";
import type * as yearInReview from "../yearInReview.js";
import type * as yearStats from "../yearStats.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  crons: typeof crons;
  esv: typeof esv;
  feedback: typeof feedback;
  gospelParallels: typeof gospelParallels;
  highlights: typeof highlights;
  http: typeof http;
  "lib/auth": typeof lib_auth;
  "lib/dayStamp": typeof lib_dayStamp;
  "lib/deleteAccount": typeof lib_deleteAccount;
  "lib/freezeScopePacks": typeof lib_freezeScopePacks;
  "lib/heartList": typeof lib_heartList;
  "lib/heldPassageAttempts": typeof lib_heldPassageAttempts;
  "lib/heldVerseAttempts": typeof lib_heldVerseAttempts;
  "lib/inMemoryBackfill": typeof lib_inMemoryBackfill;
  "lib/memorize": typeof lib_memorize;
  "lib/memoryHome": typeof lib_memoryHome;
  "lib/noteContent": typeof lib_noteContent;
  "lib/onboarding": typeof lib_onboarding;
  "lib/packUpNext": typeof lib_packUpNext;
  "lib/packs": typeof lib_packs;
  "lib/passageCelebration": typeof lib_passageCelebration;
  "lib/passageDue": typeof lib_passageDue;
  "lib/passageMemory": typeof lib_passageMemory;
  "lib/passageValues": typeof lib_passageValues;
  "lib/practiceBackfill": typeof lib_practiceBackfill;
  "lib/publicValues": typeof lib_publicValues;
  "lib/reviewActivityDays": typeof lib_reviewActivityDays;
  "lib/savedVerses": typeof lib_savedVerses;
  "lib/seed/devSeedSupport": typeof lib_seed_devSeedSupport;
  "lib/tags": typeof lib_tags;
  "lib/tutorial": typeof lib_tutorial;
  "lib/unifiedReview": typeof lib_unifiedReview;
  "lib/verseMemory": typeof lib_verseMemory;
  "lib/verseRefs": typeof lib_verseRefs;
  "lib/yearInReview": typeof lib_yearInReview;
  "lib/yearInReviewValues": typeof lib_yearInReviewValues;
  "lib/yearStats": typeof lib_yearStats;
  memoryHome: typeof memoryHome;
  migrations: typeof migrations;
  noteDrafts: typeof noteDrafts;
  noteTransfer: typeof noteTransfer;
  noteVerseLinks: typeof noteVerseLinks;
  notes: typeof notes;
  onboarding: typeof onboarding;
  packs: typeof packs;
  passageMemory: typeof passageMemory;
  savedVerses: typeof savedVerses;
  seed: typeof seed;
  seedPreviewMemory: typeof seedPreviewMemory;
  serverClock: typeof serverClock;
  studySessions: typeof studySessions;
  tags: typeof tags;
  userSettings: typeof userSettings;
  users: typeof users;
  verseLinks: typeof verseLinks;
  verseMemory: typeof verseMemory;
  verseRefs: typeof verseRefs;
  yearInReview: typeof yearInReview;
  yearStats: typeof yearStats;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
