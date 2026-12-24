import { mutation } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { getCurrentUserId } from "./lib/auth";
import { resetNoteMilestones } from "./lib/onboarding";
import { rebuildYearStats } from "./lib/yearStats";
import {
  assertDevOnlySeedAllowed,
  buildVerseAnchorsForChapter,
  chapterKey,
  clampInteger,
  createRng,
  normalizeTags,
  pickBalancedVerseAnchor,
  pickOne,
  randomInt,
  sampleWithoutReplacement,
} from "./lib/seed/devSeedSupport";

type Testament = "OT" | "NT";

type ChapterTarget = {
  book: string;
  chapter: number;
  testament: Testament;
};

type ThemeKey =
  | "covenant-law"
  | "wisdom-discernment"
  | "prayer-worship"
  | "repentance-grace"
  | "justice-mercy"
  | "prophecy-kingdom"
  | "discipleship-mission"
  | "suffering-hope"
  | "humility-service"
  | "family-vocation"
  | "spirit-holiness"
  | "jesus-identity";

type ThemeTemplate = {
  key: ThemeKey;
  tags: string[];
  observations: string[];
  questions: string[];
  applications: string[];
};

const DEV_DEFAULT_CHAPTER_COUNT = 50;
const DEV_DEFAULT_HEAVY_CHAPTER_COUNT = 10;
const DEV_DEFAULT_BASE_NOTES = 10;
const DEV_DEFAULT_HEAVY_NOTES = 40;
const DEV_DEFAULT_OT_CHAPTERS = 30;
const STARTER_TAGS = [
  "god's character",
  "jesus",
  "holy spirit",
  "sin & repentance",
  "salvation & grace",
  "covenant",
  "law",
  "prophecy",
  "faith & trust",
  "prayer",
  "worship & praise",
  "obedience",
  "suffering & trials",
  "hope & encouragement",
  "fear & anxiety",
  "pride & humility",
  "wisdom & discernment",
  "temptation",
  "love & compassion",
  "forgiveness & reconciliation",
  "justice & mercy",
  "money & generosity",
  "marriage & family",
  "work & vocation",
  "church & community",
  "discipleship",
  "evangelism & mission",
  "leadership & service",
  "creation & fall",
  "kingdom of god",
] as const;

const BOOKS: Array<{ name: string; chapters: number; testament: Testament }> = [
  { name: "Genesis", chapters: 50, testament: "OT" },
  { name: "Exodus", chapters: 40, testament: "OT" },
  { name: "Leviticus", chapters: 27, testament: "OT" },
  { name: "Numbers", chapters: 36, testament: "OT" },
  { name: "Deuteronomy", chapters: 34, testament: "OT" },
  { name: "Joshua", chapters: 24, testament: "OT" },
  { name: "Judges", chapters: 21, testament: "OT" },
  { name: "Ruth", chapters: 4, testament: "OT" },
  { name: "1 Samuel", chapters: 31, testament: "OT" },
  { name: "2 Samuel", chapters: 24, testament: "OT" },
  { name: "1 Kings", chapters: 22, testament: "OT" },
  { name: "2 Kings", chapters: 25, testament: "OT" },
  { name: "1 Chronicles", chapters: 29, testament: "OT" },
  { name: "2 Chronicles", chapters: 36, testament: "OT" },
  { name: "Ezra", chapters: 10, testament: "OT" },
  { name: "Nehemiah", chapters: 13, testament: "OT" },
  { name: "Esther", chapters: 10, testament: "OT" },
  { name: "Job", chapters: 42, testament: "OT" },
  { name: "Psalms", chapters: 150, testament: "OT" },
  { name: "Proverbs", chapters: 31, testament: "OT" },
  { name: "Ecclesiastes", chapters: 12, testament: "OT" },
  { name: "Song of Solomon", chapters: 8, testament: "OT" },
  { name: "Isaiah", chapters: 66, testament: "OT" },
  { name: "Jeremiah", chapters: 52, testament: "OT" },
  { name: "Lamentations", chapters: 5, testament: "OT" },
  { name: "Ezekiel", chapters: 48, testament: "OT" },
  { name: "Daniel", chapters: 12, testament: "OT" },
  { name: "Hosea", chapters: 14, testament: "OT" },
  { name: "Joel", chapters: 3, testament: "OT" },
  { name: "Amos", chapters: 9, testament: "OT" },
  { name: "Obadiah", chapters: 1, testament: "OT" },
  { name: "Jonah", chapters: 4, testament: "OT" },
  { name: "Micah", chapters: 7, testament: "OT" },
  { name: "Nahum", chapters: 3, testament: "OT" },
  { name: "Habakkuk", chapters: 3, testament: "OT" },
  { name: "Zephaniah", chapters: 3, testament: "OT" },
  { name: "Haggai", chapters: 2, testament: "OT" },
  { name: "Zechariah", chapters: 14, testament: "OT" },
  { name: "Malachi", chapters: 4, testament: "OT" },
  { name: "Matthew", chapters: 28, testament: "NT" },
  { name: "Mark", chapters: 16, testament: "NT" },
  { name: "Luke", chapters: 24, testament: "NT" },
  { name: "John", chapters: 21, testament: "NT" },
  { name: "Acts", chapters: 28, testament: "NT" },
  { name: "Romans", chapters: 16, testament: "NT" },
  { name: "1 Corinthians", chapters: 16, testament: "NT" },
  { name: "2 Corinthians", chapters: 13, testament: "NT" },
  { name: "Galatians", chapters: 6, testament: "NT" },
  { name: "Ephesians", chapters: 6, testament: "NT" },
  { name: "Philippians", chapters: 4, testament: "NT" },
  { name: "Colossians", chapters: 4, testament: "NT" },
  { name: "1 Thessalonians", chapters: 5, testament: "NT" },
  { name: "2 Thessalonians", chapters: 3, testament: "NT" },
  { name: "1 Timothy", chapters: 6, testament: "NT" },
  { name: "2 Timothy", chapters: 4, testament: "NT" },
  { name: "Titus", chapters: 3, testament: "NT" },
  { name: "Philemon", chapters: 1, testament: "NT" },
  { name: "Hebrews", chapters: 13, testament: "NT" },
  { name: "James", chapters: 5, testament: "NT" },
  { name: "1 Peter", chapters: 5, testament: "NT" },
  { name: "2 Peter", chapters: 3, testament: "NT" },
  { name: "1 John", chapters: 5, testament: "NT" },
  { name: "2 John", chapters: 1, testament: "NT" },
  { name: "3 John", chapters: 1, testament: "NT" },
  { name: "Jude", chapters: 1, testament: "NT" },
  { name: "Revelation", chapters: 22, testament: "NT" },
];

const THEME_TEMPLATES: ThemeTemplate[] = [
  {
    key: "covenant-law",
    tags: ["covenant", "law", "obedience", "god's character"],
    observations: [
      "This section highlights how God's covenant shapes daily faithfulness.",
      "The commands here frame obedience as a response to grace, not mere duty.",
      "The passage ties God's character to His covenant promises.",
    ],
    questions: [
      "Where am I treating obedience as optional rather than covenant faithfulness?",
      "What part of God's instruction do I resist because it costs me comfort?",
      "How does this passage deepen my trust in God's consistency?",
    ],
    applications: [
      "This week I want to obey quickly in one specific area I have delayed.",
      "I will pray through this command and ask for a willing heart.",
      "I need to align one practical decision with God's covenant priorities.",
    ],
  },
  {
    key: "wisdom-discernment",
    tags: ["wisdom & discernment", "faith & trust", "obedience"],
    observations: [
      "The text contrasts surface-level choices with wise, God-centered discernment.",
      "Wisdom here is relational and moral, not only intellectual.",
      "This chapter exposes the long-term fruit of small decisions.",
    ],
    questions: [
      "What decision in front of me needs patient discernment?",
      "Am I listening more to urgency or to wisdom?",
      "Where is God inviting me to trust Him instead of leaning on impulse?",
    ],
    applications: [
      "I will pause and pray before making my next major choice.",
      "I should seek counsel from a mature believer on this issue.",
      "I want to build one daily habit that trains wise attention to God.",
    ],
  },
  {
    key: "prayer-worship",
    tags: ["prayer", "worship & praise", "hope & encouragement"],
    observations: [
      "This chapter models worship that is honest about struggle and still hopeful.",
      "Prayer here is rooted in who God is, not only in what I need.",
      "The movement from lament to praise feels deeply pastoral.",
    ],
    questions: [
      "How can my prayer life become more God-centered this week?",
      "Where do I need to turn anxiety into worship?",
      "What truth about God can anchor my next prayer?",
    ],
    applications: [
      "I will spend dedicated time in thanksgiving before requests.",
      "I want to memorize one line from this chapter for prayer.",
      "I will end today by naming specific reasons to praise God.",
    ],
  },
  {
    key: "repentance-grace",
    tags: ["sin & repentance", "salvation & grace", "faith & trust"],
    observations: [
      "The passage presents repentance as a doorway into grace, not shame.",
      "God's mercy appears stronger than the failures being confronted.",
      "The call here is both truthful and deeply hopeful.",
    ],
    questions: [
      "What do I need to confess honestly before God today?",
      "Where have I minimized sin instead of bringing it into the light?",
      "How does grace reshape my response to failure?",
    ],
    applications: [
      "I will confess specifically and receive God's forgiveness with faith.",
      "I should make one concrete step of repentance, not just good intentions.",
      "I want to remember that grace changes both guilt and direction.",
    ],
  },
  {
    key: "justice-mercy",
    tags: ["justice & mercy", "love & compassion", "leadership & service"],
    observations: [
      "This chapter refuses to separate true justice from mercy.",
      "God's concern for the vulnerable is central, not peripheral.",
      "Leadership in this text is measured by integrity and compassion.",
    ],
    questions: [
      "Who around me is being overlooked and needs practical care?",
      "Where am I tempted to choose comfort over justice?",
      "How can I mirror God's mercy in a hard relationship?",
    ],
    applications: [
      "I will take one practical action for someone with less voice.",
      "I should evaluate my influence through the lens of service.",
      "I want to practice mercy without lowering my commitment to truth.",
    ],
  },
  {
    key: "prophecy-kingdom",
    tags: ["prophecy", "kingdom of god", "hope & encouragement"],
    observations: [
      "The prophetic vision lifts the horizon toward God's future kingdom.",
      "Judgment and hope are held together with moral clarity.",
      "This text calls for present faithfulness in light of promised restoration.",
    ],
    questions: [
      "How does God's future kingdom reshape my present priorities?",
      "Where do I need hope that is anchored in God's promises?",
      "What habits would change if I truly believed this promise?",
    ],
    applications: [
      "I want to endure faithfully with a long-view perspective.",
      "I will encourage someone else with a specific promise from this text.",
      "I need to release cynicism and practice expectant hope.",
    ],
  },
  {
    key: "discipleship-mission",
    tags: ["discipleship", "evangelism & mission", "church & community"],
    observations: [
      "This passage shows discipleship as formation for mission, not private growth only.",
      "Following Jesus here includes both learning and going.",
      "Community is portrayed as a witness-bearing people.",
    ],
    questions: [
      "Who is God inviting me to intentionally disciple right now?",
      "Where is fear keeping me from gospel conversations?",
      "How can our community embody this mission more clearly?",
    ],
    applications: [
      "I will pray for one specific person and pursue a spiritual conversation.",
      "I want to practice one visible act of service that points to Jesus.",
      "I should open space for shared mission in my weekly rhythm.",
    ],
  },
  {
    key: "suffering-hope",
    tags: ["suffering & trials", "hope & encouragement", "faith & trust"],
    observations: [
      "The chapter does not dismiss suffering, but reframes it with hope.",
      "Faith is described here as endurance under pressure.",
      "God's nearness in hardship is a repeated theme in this text.",
    ],
    questions: [
      "What trial am I facing that needs renewed trust in God?",
      "Where have I interpreted hardship as abandonment rather than formation?",
      "How can I encourage someone else in their suffering today?",
    ],
    applications: [
      "I will bring this burden to God with honest faith.",
      "I want to practice resilient hope instead of emotional withdrawal.",
      "I should encourage another believer with words rooted in Scripture.",
    ],
  },
  {
    key: "humility-service",
    tags: ["pride & humility", "leadership & service", "church & community"],
    observations: [
      "This chapter defines greatness through humility and service.",
      "The text exposes pride by redirecting attention to others.",
      "Leadership here is measured by sacrificial love.",
    ],
    questions: [
      "Where is pride quietly shaping my relationships?",
      "How can I choose hidden service over recognition this week?",
      "What would humble leadership look like in my current responsibilities?",
    ],
    applications: [
      "I will intentionally serve someone without seeking credit.",
      "I need to repent of self-protection and choose humility.",
      "I want to listen first and lead with gentleness.",
    ],
  },
  {
    key: "family-vocation",
    tags: ["marriage & family", "work & vocation", "money & generosity"],
    observations: [
      "This text brings everyday roles under the lordship of God.",
      "Faithfulness in family and work is portrayed as spiritual worship.",
      "The chapter links stewardship with generosity and trust.",
    ],
    questions: [
      "How can I honor God more faithfully in my daily work?",
      "Where does my household need greater grace and patience?",
      "What does generous stewardship look like in my current season?",
    ],
    applications: [
      "I will do one routine responsibility with intentional worship.",
      "I want to practice generosity in a concrete and measurable way.",
      "I should initiate one restorative conversation at home.",
    ],
  },
  {
    key: "spirit-holiness",
    tags: ["holy spirit", "temptation", "obedience", "faith & trust"],
    observations: [
      "The passage emphasizes dependence on the Spirit for faithful obedience.",
      "Temptation is met here with truth, vigilance, and surrendered trust.",
      "Holiness is shown as Spirit-formed character over time.",
    ],
    questions: [
      "What temptation pattern needs Spirit-enabled resistance today?",
      "Where am I trying to grow spiritually in my own strength?",
      "How can I become more attentive to the Spirit's conviction?",
    ],
    applications: [
      "I will pre-decide one faithful response to a recurring temptation.",
      "I want to pray for the Spirit's help before difficult moments.",
      "I should build accountability into one area where I feel weak.",
    ],
  },
  {
    key: "jesus-identity",
    tags: ["jesus", "salvation & grace", "kingdom of god"],
    observations: [
      "This chapter centers on who Jesus is and what His kingdom brings.",
      "The text reveals Jesus' authority alongside compassion.",
      "The gospel message here confronts both unbelief and self-reliance.",
    ],
    questions: [
      "What response does this passage call me to make toward Jesus?",
      "Where am I admiring Jesus without truly following Him?",
      "How does this chapter expand my understanding of grace?",
    ],
    applications: [
      "I will respond to Jesus with trust, not mere familiarity.",
      "I want to reorder one priority around the values of His kingdom.",
      "I should share one insight about Jesus with a friend this week.",
    ],
  },
];

const GOSPEL_BOOKS = new Set(["Matthew", "Mark", "Luke", "John"]);
const WISDOM_BOOKS = new Set([
  "Job",
  "Psalms",
  "Proverbs",
  "Ecclesiastes",
  "Song of Solomon",
]);
const PROPHET_BOOKS = new Set([
  "Isaiah",
  "Jeremiah",
  "Lamentations",
  "Ezekiel",
  "Daniel",
  "Hosea",
  "Joel",
  "Amos",
  "Obadiah",
  "Jonah",
  "Micah",
  "Nahum",
  "Habakkuk",
  "Zephaniah",
  "Haggai",
  "Zechariah",
  "Malachi",
]);
const TORAH_BOOKS = new Set([
  "Genesis",
  "Exodus",
  "Leviticus",
  "Numbers",
  "Deuteronomy",
]);
const LETTER_BOOKS = new Set([
  "Romans",
  "1 Corinthians",
  "2 Corinthians",
  "Galatians",
  "Ephesians",
  "Philippians",
  "Colossians",
  "1 Thessalonians",
  "2 Thessalonians",
  "1 Timothy",
  "2 Timothy",
  "Titus",
  "Philemon",
  "Hebrews",
  "James",
  "1 Peter",
  "2 Peter",
  "1 John",
  "2 John",
  "3 John",
  "Jude",
]);

function buildChapterPool(): ChapterTarget[] {
  const chapters: ChapterTarget[] = [];
  for (const book of BOOKS) {
    for (let chapter = 1; chapter <= book.chapters; chapter += 1) {
      chapters.push({
        book: book.name,
        chapter,
        testament: book.testament,
      });
    }
  }
  return chapters;
}

function pickThemeKeyForChapter(
  rng: () => number,
  chapter: ChapterTarget,
): ThemeKey {
  if (GOSPEL_BOOKS.has(chapter.book)) {
    return pickOne(rng, [
      "jesus-identity",
      "discipleship-mission",
      "humility-service",
      "suffering-hope",
    ]);
  }
  if (LETTER_BOOKS.has(chapter.book)) {
    return pickOne(rng, [
      "discipleship-mission",
      "spirit-holiness",
      "humility-service",
      "family-vocation",
    ]);
  }
  if (chapter.book === "Acts") {
    return pickOne(rng, [
      "discipleship-mission",
      "spirit-holiness",
      "humility-service",
    ]);
  }
  if (chapter.book === "Revelation") {
    return pickOne(rng, [
      "prophecy-kingdom",
      "suffering-hope",
      "jesus-identity",
    ]);
  }
  if (WISDOM_BOOKS.has(chapter.book)) {
    return pickOne(rng, [
      "wisdom-discernment",
      "prayer-worship",
      "family-vocation",
      "suffering-hope",
    ]);
  }
  if (PROPHET_BOOKS.has(chapter.book)) {
    return pickOne(rng, [
      "prophecy-kingdom",
      "justice-mercy",
      "repentance-grace",
      "covenant-law",
    ]);
  }
  if (TORAH_BOOKS.has(chapter.book)) {
    return pickOne(rng, [
      "covenant-law",
      "repentance-grace",
      "justice-mercy",
      "wisdom-discernment",
    ]);
  }
  if (chapter.testament === "NT") {
    return pickOne(rng, [
      "jesus-identity",
      "discipleship-mission",
      "spirit-holiness",
      "suffering-hope",
    ]);
  }
  return pickOne(rng, [
    "covenant-law",
    "wisdom-discernment",
    "justice-mercy",
    "repentance-grace",
  ]);
}

function getThemeTemplate(themeKey: ThemeKey): ThemeTemplate {
  const direct = THEME_TEMPLATES.find((theme) => theme.key === themeKey);
  if (direct) return direct;
  return THEME_TEMPLATES[0];
}

function buildLogicalTags(rng: () => number, theme: ThemeTemplate): string[] {
  const tags = [...theme.tags];
  const selected = sampleWithoutReplacement(
    rng,
    tags,
    Math.min(tags.length, randomInt(rng, 2, 3)),
  );
  if (rng() < 0.3) {
    selected.push(pickOne(rng, [...STARTER_TAGS]));
  }
  return normalizeTags(selected);
}

function buildLogicalNoteContent(
  rng: () => number,
  chapter: ChapterTarget,
  noteOrdinal: number,
  totalForChapter: number,
  theme: ThemeTemplate,
): string {
  const observation = pickOne(rng, theme.observations);
  const question = pickOne(rng, theme.questions);
  const application = pickOne(rng, theme.applications);
  const focusPrefix = `Study Note ${noteOrdinal}/${totalForChapter} - ${chapter.book} ${chapter.chapter}`;
  return `${focusPrefix}\n\nObservation: ${observation}\nQuestion: ${question}\nApplication: ${application}`;
}

async function upsertStarterTagsInCatalog(
  ctx: Pick<MutationCtx, "db">,
  userId: Id<"users">,
  tags: Set<string>,
  now: number,
): Promise<void> {
  for (const tag of tags) {
    const existing = await ctx.db
      .query("userTags")
      .withIndex("by_userId_tag", (q) => q.eq("userId", userId).eq("tag", tag))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        label: existing.label || tag,
        source: existing.source === "custom" ? "custom" : "starter",
        updatedAt: now,
        lastUsedAt: now,
      });
      continue;
    }
    await ctx.db.insert("userTags", {
      userId,
      tag,
      label: tag,
      source: "starter",
      createdAt: now,
      updatedAt: now,
      lastUsedAt: now,
    });
  }
}

export const seedDevChapterNotes = mutation({
  args: {
    confirmReplace: v.boolean(),
    chapterCount: v.optional(v.number()),
    heavyChapterCount: v.optional(v.number()),
    baseNotesPerChapter: v.optional(v.number()),
    heavyNotesPerChapter: v.optional(v.number()),
    seed: v.optional(v.number()),
  },
  returns: v.object({
    seed: v.number(),
    selectedChapters: v.number(),
    heavyChapters: v.number(),
    notesCreated: v.number(),
    verseRefsCreated: v.number(),
    linksCreated: v.number(),
    testamentDistribution: v.object({
      ot: v.number(),
      nt: v.number(),
    }),
    cleanup: v.object({
      notesDeleted: v.number(),
      linksDeleted: v.number(),
      verseRefsDeleted: v.number(),
    }),
    usedTags: v.array(v.string()),
    chapterSummaries: v.array(
      v.object({
        book: v.string(),
        chapter: v.number(),
        testament: v.union(v.literal("OT"), v.literal("NT")),
        isHeavy: v.boolean(),
        noteCount: v.number(),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    assertDevOnlySeedAllowed();
    if (!args.confirmReplace) {
      throw new Error(
        "Set confirmReplace=true to acknowledge replacing your existing note data.",
      );
    }

    const userId = await getCurrentUserId(ctx);
    const seed = clampInteger(
      args.seed,
      1,
      Number.MAX_SAFE_INTEGER,
      Date.now(),
    );
    const chapterCount = clampInteger(
      args.chapterCount,
      2,
      120,
      DEV_DEFAULT_CHAPTER_COUNT,
    );
    const heavyChapterCount = clampInteger(
      args.heavyChapterCount,
      1,
      chapterCount,
      DEV_DEFAULT_HEAVY_CHAPTER_COUNT,
    );
    const baseNotesPerChapter = clampInteger(
      args.baseNotesPerChapter,
      1,
      50,
      DEV_DEFAULT_BASE_NOTES,
    );
    const heavyNotesPerChapter = clampInteger(
      args.heavyNotesPerChapter,
      2,
      120,
      DEV_DEFAULT_HEAVY_NOTES,
    );
    const rng = createRng(seed);
    const now = Date.now();

    const notes = await ctx.db
      .query("notes")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();

    let linksDeleted = 0;
    let notesDeleted = 0;
    let verseRefsDeleted = 0;
    const referencedVerseRefIds = new Set<Id<"verseRefs">>();

    for (const note of notes) {
      const links = await ctx.db
        .query("noteVerseLinks")
        .withIndex("by_noteId", (q) => q.eq("noteId", note._id))
        .collect();
      for (const link of links) {
        referencedVerseRefIds.add(link.verseRefId);
        await ctx.db.delete(link._id);
        linksDeleted += 1;
      }
      await ctx.db.delete(note._id);
      notesDeleted += 1;
    }

    for (const verseRefId of referencedVerseRefIds) {
      const ref = await ctx.db.get(verseRefId);
      if (!ref || ref.userId !== userId) continue;

      const stillLinkedToNote = await ctx.db
        .query("noteVerseLinks")
        .withIndex("by_verseRefId", (q) => q.eq("verseRefId", verseRefId))
        .first();
      if (stillLinkedToNote) continue;

      const stillLinkedPrimary = await ctx.db
        .query("verseLinks")
        .withIndex("by_verseRefId1", (q) => q.eq("verseRefId1", verseRefId))
        .first();
      if (stillLinkedPrimary) continue;

      const stillLinkedSecondary = await ctx.db
        .query("verseLinks")
        .withIndex("by_verseRefId2", (q) => q.eq("verseRefId2", verseRefId))
        .first();
      if (stillLinkedSecondary) continue;

      await ctx.db.delete(verseRefId);
      verseRefsDeleted += 1;
    }

    const pool = buildChapterPool();
    const otPool = pool.filter((chapter) => chapter.testament === "OT");
    const ntPool = pool.filter((chapter) => chapter.testament === "NT");
    const targetOtChapters = clampInteger(
      Math.round(
        (chapterCount * DEV_DEFAULT_OT_CHAPTERS) / DEV_DEFAULT_CHAPTER_COUNT,
      ),
      1,
      chapterCount - 1,
      DEV_DEFAULT_OT_CHAPTERS,
    );
    const targetNtChapters = chapterCount - targetOtChapters;

    const selectedOt = sampleWithoutReplacement(
      rng,
      otPool,
      Math.min(targetOtChapters, otPool.length),
    );
    const selectedNt = sampleWithoutReplacement(
      rng,
      ntPool,
      Math.min(targetNtChapters, ntPool.length),
    );
    const selectedChapters = sampleWithoutReplacement(
      rng,
      [...selectedOt, ...selectedNt],
      chapterCount,
    );
    const heavyChapterKeys = new Set(
      sampleWithoutReplacement(rng, selectedChapters, heavyChapterCount).map(
        (chapter) => chapterKey(chapter),
      ),
    );

    const verseRefCache = new Map<string, Id<"verseRefs">>();
    let notesCreated = 0;
    let linksCreated = 0;
    let verseRefsCreated = 0;
    const usedTags = new Set<string>();
    const chapterSummaries: Array<{
      book: string;
      chapter: number;
      testament: Testament;
      isHeavy: boolean;
      noteCount: number;
    }> = [];

    for (const chapter of selectedChapters) {
      const isHeavy = heavyChapterKeys.has(chapterKey(chapter));
      const noteCount = isHeavy ? heavyNotesPerChapter : baseNotesPerChapter;
      const verseAnchors = buildVerseAnchorsForChapter(noteCount);
      const verseUsage = new Map<number, number>(
        verseAnchors.map((anchor) => [anchor, 0]),
      );
      chapterSummaries.push({
        book: chapter.book,
        chapter: chapter.chapter,
        testament: chapter.testament,
        isHeavy,
        noteCount,
      });

      for (let index = 1; index <= noteCount; index += 1) {
        const themeKey = pickThemeKeyForChapter(rng, chapter);
        const theme = getThemeTemplate(themeKey);
        const tags = buildLogicalTags(rng, theme);
        for (const tag of tags) {
          usedTags.add(tag);
        }

        const content = buildLogicalNoteContent(
          rng,
          chapter,
          index,
          noteCount,
          theme,
        );
        const noteId = await ctx.db.insert("notes", {
          userId,
          content,
          tags,
          createdAt: now,
          updatedAt: now,
        });
        notesCreated += 1;

        const startVerse = pickBalancedVerseAnchor(
          rng,
          verseAnchors,
          verseUsage,
        );
        verseUsage.set(startVerse, (verseUsage.get(startVerse) ?? 0) + 1);
        const endVerse = startVerse;
        const verseRefKey = `${chapter.book}:${chapter.chapter}:${startVerse}:${endVerse}`;
        let verseRefId = verseRefCache.get(verseRefKey);
        if (!verseRefId) {
          const existingRef = await ctx.db
            .query("verseRefs")
            .withIndex("by_userId_book_chapter_verses", (q) =>
              q
                .eq("userId", userId)
                .eq("book", chapter.book)
                .eq("chapter", chapter.chapter)
                .eq("startVerse", startVerse)
                .eq("endVerse", endVerse),
            )
            .first();
          if (existingRef) {
            verseRefId = existingRef._id;
          } else {
            verseRefId = await ctx.db.insert("verseRefs", {
              userId,
              book: chapter.book,
              chapter: chapter.chapter,
              startVerse,
              endVerse,
            });
            verseRefsCreated += 1;
          }
          verseRefCache.set(verseRefKey, verseRefId);
        }

        await ctx.db.insert("noteVerseLinks", {
          userId,
          noteId,
          verseRefId,
        });
        linksCreated += 1;
      }
    }

    await upsertStarterTagsInCatalog(ctx, userId, usedTags, now);

    const selectedIn = (testament: Testament) =>
      chapterSummaries.filter((chapter) => chapter.testament === testament)
        .length;

    await resetNoteMilestones(ctx, userId);
    await rebuildYearStats(ctx, userId, now);

    return {
      seed,
      selectedChapters: chapterSummaries.length,
      heavyChapters: chapterSummaries.filter((chapter) => chapter.isHeavy)
        .length,
      notesCreated,
      verseRefsCreated,
      linksCreated,
      testamentDistribution: {
        ot: selectedIn("OT"),
        nt: selectedIn("NT"),
      },
      cleanup: {
        notesDeleted,
        linksDeleted,
        verseRefsDeleted,
      },
      usedTags: Array.from(usedTags).sort(),
      chapterSummaries: chapterSummaries.sort((a, b) => {
        if (a.book === b.book) return a.chapter - b.chapter;
        return a.book.localeCompare(b.book);
      }),
    };
  },
});
