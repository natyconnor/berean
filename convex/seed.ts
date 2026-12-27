import { mutation } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { getCurrentUserId } from "./lib/auth";
import { resetNoteMilestones } from "./lib/onboarding";
import { syncUserTagsFromNote } from "./lib/tags";
import { findVerseRefId } from "./lib/verseRefs";
import { rebuildYearStats } from "./lib/yearStats";
import {
  assertDevOnlySeedAllowed,
  buildVerseAnchorsForChapter,
  chapterKey,
  createRng,
  pickBalancedVerseAnchor,
  pickOne,
  randomInt,
  sampleWithoutReplacement,
} from "./lib/seed/devSeedSupport";
import { BIBLE_BOOKS } from "../src/lib/bible-books";
import { bibleSectionOf, type BibleSectionId } from "../src/lib/bible-sections";
import { ALL_STARTER_TAGS } from "../src/lib/starter-tags";
import { normalizeTags } from "../src/lib/tag-utils";

type ChapterTarget = {
  book: string;
  chapter: number;
  testament: "OT" | "NT";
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

const OT_CHAPTER_COUNT = 30;
const NT_CHAPTER_COUNT = 20;
const HEAVY_CHAPTER_COUNT = 10;
const BASE_NOTES_PER_CHAPTER = 10;
const HEAVY_NOTES_PER_CHAPTER = 40;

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

const SECTION_THEMES: Record<BibleSectionId, ThemeKey[]> = {
  law: [
    "covenant-law",
    "repentance-grace",
    "justice-mercy",
    "wisdom-discernment",
  ],
  history: [
    "covenant-law",
    "wisdom-discernment",
    "justice-mercy",
    "repentance-grace",
  ],
  wisdom: [
    "wisdom-discernment",
    "prayer-worship",
    "family-vocation",
    "suffering-hope",
  ],
  prophets: [
    "prophecy-kingdom",
    "justice-mercy",
    "repentance-grace",
    "covenant-law",
  ],
  gospels: [
    "jesus-identity",
    "discipleship-mission",
    "humility-service",
    "suffering-hope",
  ],
  letters: [
    "discipleship-mission",
    "spirit-holiness",
    "humility-service",
    "family-vocation",
  ],
  revelation: ["prophecy-kingdom", "suffering-hope", "jesus-identity"],
};
const ACTS_THEMES: ThemeKey[] = [
  "discipleship-mission",
  "spirit-holiness",
  "humility-service",
];

function buildChapterPool(): ChapterTarget[] {
  const chapters: ChapterTarget[] = [];
  for (const book of BIBLE_BOOKS) {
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

function pickThemeForChapter(
  rng: () => number,
  chapter: ChapterTarget,
): ThemeTemplate {
  const themeKey = pickOne(
    rng,
    chapter.book === "Acts"
      ? ACTS_THEMES
      : SECTION_THEMES[bibleSectionOf(chapter.book)!.id],
  );
  return THEME_TEMPLATES.find((theme) => theme.key === themeKey)!;
}

function buildLogicalTags(rng: () => number, theme: ThemeTemplate): string[] {
  const selected = sampleWithoutReplacement(
    rng,
    theme.tags,
    randomInt(rng, 2, 3),
  );
  if (rng() < 0.3) {
    selected.push(pickOne(rng, ALL_STARTER_TAGS));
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

export const seedDevChapterNotes = mutation({
  args: {
    confirmReplace: v.boolean(),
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
  }),
  handler: async (ctx, args) => {
    assertDevOnlySeedAllowed();
    if (!args.confirmReplace) {
      throw new Error(
        "Set confirmReplace=true to acknowledge replacing your existing note data.",
      );
    }

    const userId = await getCurrentUserId(ctx);
    const now = Date.now();
    const seed = args.seed ?? now;
    const rng = createRng(seed);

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
    const selectedOt = sampleWithoutReplacement(
      rng,
      pool.filter((chapter) => chapter.testament === "OT"),
      OT_CHAPTER_COUNT,
    );
    const selectedNt = sampleWithoutReplacement(
      rng,
      pool.filter((chapter) => chapter.testament === "NT"),
      NT_CHAPTER_COUNT,
    );
    const selectedChapters = sampleWithoutReplacement(
      rng,
      [...selectedOt, ...selectedNt],
      OT_CHAPTER_COUNT + NT_CHAPTER_COUNT,
    );
    const heavyChapterKeys = new Set(
      sampleWithoutReplacement(rng, selectedChapters, HEAVY_CHAPTER_COUNT).map(
        (chapter) => chapterKey(chapter),
      ),
    );

    const verseRefCache = new Map<string, Id<"verseRefs">>();
    let notesCreated = 0;
    let linksCreated = 0;
    let verseRefsCreated = 0;
    const usedTags = new Set<string>();

    for (const chapter of selectedChapters) {
      const noteCount = heavyChapterKeys.has(chapterKey(chapter))
        ? HEAVY_NOTES_PER_CHAPTER
        : BASE_NOTES_PER_CHAPTER;
      const verseAnchors = buildVerseAnchorsForChapter(noteCount);
      const verseUsage = new Map<number, number>(
        verseAnchors.map((anchor) => [anchor, 0]),
      );

      for (let index = 1; index <= noteCount; index += 1) {
        const theme = pickThemeForChapter(rng, chapter);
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
        const verseRefKey = `${chapterKey(chapter)}:${startVerse}`;
        let verseRefId = verseRefCache.get(verseRefKey);
        if (!verseRefId) {
          const ref = {
            book: chapter.book,
            chapter: chapter.chapter,
            startVerse,
            endVerse: startVerse,
          };
          const existingId = await findVerseRefId(ctx, userId, ref);
          if (!existingId) verseRefsCreated += 1;
          verseRefId =
            existingId ??
            (await ctx.db.insert("verseRefs", { userId, ...ref }));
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

    await syncUserTagsFromNote(ctx, userId, [...usedTags], now, "starter");
    await resetNoteMilestones(ctx, userId);
    await rebuildYearStats(ctx, userId, now);

    return {
      seed,
      selectedChapters: selectedChapters.length,
      heavyChapters: heavyChapterKeys.size,
      notesCreated,
      verseRefsCreated,
      linksCreated,
      testamentDistribution: {
        ot: selectedOt.length,
        nt: selectedNt.length,
      },
      cleanup: {
        notesDeleted,
        linksDeleted,
        verseRefsDeleted,
      },
      usedTags: Array.from(usedTags).sort(),
    };
  },
});
