import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { motion } from "framer-motion";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Download, Loader2 } from "lucide-react";

import { api } from "../../../convex/_generated/api";
import type { TutorialStatus } from "../../../convex/lib/tutorial";
import { ImportExportSection } from "@/components/settings/import-export-section";
import { useTutorial } from "@/components/tutorial/tutorial-context";
import { useTabs } from "@/lib/use-tabs";
import { Button } from "@/components/ui/button";
import { TooltipButton } from "@/components/ui/tooltip-button";
import { isMacBrowser } from "@/lib/desktop-platform";
import {
  ALL_STARTER_TAGS,
  DEFAULT_STARTER_TAG_CATEGORY_COLORS,
} from "@/lib/starter-tags";
import { normalizeTag } from "@/lib/tag-utils";
import { CustomTagsSection } from "@/components/settings/custom-tags-section";
import { StarterTagsSection } from "@/components/settings/starter-tags-section";
import { DevSeedSection } from "@/components/settings/dev-seed-section";
import { TutorialActionsSection } from "@/components/settings/tutorial-actions-section";
import { DeleteCustomTagDialog } from "@/components/settings/delete-custom-tag-dialog";
import { DeleteAccountSection } from "@/components/settings/delete-account-section";
import { LabsSection } from "@/components/settings/labs-section";
import { DesktopUpdatesSection } from "@/components/settings/desktop-updates-section";
import { YearInReviewEntry } from "@/components/settings/year-in-review-entry";
import { logInteraction } from "@/lib/dev-log";
import { userFacingErrorMessage } from "@/lib/user-facing-error";

interface SeedResultSummary {
  seed: number;
  selectedChapters: number;
  heavyChapters: number;
  notesCreated: number;
  verseRefsCreated: number;
  linksCreated: number;
  testamentDistribution: { ot: number; nt: number };
  cleanup: {
    notesDeleted: number;
    linksDeleted: number;
  };
  usedTags: string[];
}

export function SettingsPage() {
  const catalog = useQuery(api.tags.listCatalog);
  const setupStatus: TutorialStatus | undefined = useQuery(
    api.userSettings.getTutorialStatus,
  );
  const addMany = useMutation(api.tags.addMany);
  const removeMany = useMutation(api.tags.removeMany);
  const removeCustomTagAndDetach = useMutation(
    api.tags.removeCustomTagAndDetach,
  );
  const setCategoryColor = useMutation(
    api.userSettings.setStarterTagCategoryColor,
  );
  const seedDevChapterNotes = useMutation(api.seed.seedDevChapterNotes);
  const { startTour } = useTutorial();
  const { backPassageId } = useTabs();
  const navigate = useNavigate();

  const handleBack = useCallback(() => {
    logInteraction("settings", "closed");
    void navigate({
      to: "/passage/$passageId",
      params: { passageId: backPassageId },
    });
  }, [navigate, backPassageId]);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [customTagInput, setCustomTagInput] = useState("");
  const [deleteTagCandidate, setDeleteTagCandidate] = useState<string | null>(
    null,
  );
  const [seedResult, setSeedResult] = useState<SeedResultSummary | null>(null);
  const [seedError, setSeedError] = useState<string | null>(null);

  const catalogByTag = useMemo(() => {
    const entries = catalog ?? [];
    return new Map(entries.map((entry) => [entry.tag, entry]));
  }, [catalog]);

  const customTags = useMemo(
    () => (catalog ?? []).filter((entry) => entry.source === "custom"),
    [catalog],
  );

  const parsedCustomTagInput = useMemo(() => {
    const inputTags = customTagInput
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .map((part) => normalizeTag(part))
      .filter((part) => part.length > 0);

    const seen = new Set<string>();
    const duplicateTagsInInput: string[] = [];
    const duplicateTagsInCatalog: string[] = [];
    const tagsToAdd: string[] = [];

    for (const tag of inputTags) {
      if (seen.has(tag)) {
        duplicateTagsInInput.push(tag);
        continue;
      }
      seen.add(tag);

      if (catalogByTag.has(tag)) {
        duplicateTagsInCatalog.push(tag);
        continue;
      }

      tagsToAdd.push(tag);
    }

    return {
      duplicateTagsInInput,
      duplicateTagsInCatalog,
      tagsToAdd,
    };
  }, [catalogByTag, customTagInput]);

  const categoryColors = useMemo<Record<string, string>>(
    () => ({
      ...DEFAULT_STARTER_TAG_CATEGORY_COLORS,
      ...(setupStatus?.categoryColors ?? {}),
    }),
    [setupStatus?.categoryColors],
  );

  /** Colors picked here that the server doesn't have yet, by category id. */
  const [unsavedColors, setUnsavedColors] = useState<Record<string, string>>(
    {},
  );
  const draftCategoryColors = useMemo(
    () => ({ ...categoryColors, ...unsavedColors }),
    [categoryColors, unsavedColors],
  );

  const selectedStarterCount = useMemo(() => {
    let count = 0;
    for (const tag of ALL_STARTER_TAGS) {
      if (catalogByTag.has(tag)) count += 1;
    }
    return count;
  }, [catalogByTag]);

  const isLoading = catalog === undefined || setupStatus === undefined;
  const isDev = import.meta.env.DEV;

  const handleAddAll = async () => {
    setBusyAction("add-all");
    try {
      await addMany({ tags: ALL_STARTER_TAGS, source: "starter" });
      logInteraction("settings", "starter-tags-added-all", {
        tagCount: ALL_STARTER_TAGS.length,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddCategory = async (categoryId: string, tags: string[]) => {
    setBusyAction(`add-category:${categoryId}`);
    try {
      await addMany({ tags, source: "starter" });
      logInteraction("settings", "starter-tag-category-added", {
        categoryId,
        tagCount: tags.length,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleTag = async (tag: string) => {
    const existing = catalogByTag.get(tag);
    const isStarterTagInCatalog = existing?.source === "starter";
    const isCustomTagInCatalog = existing?.source === "custom";

    if (isCustomTagInCatalog) return;

    setBusyAction(`toggle:${tag}`);
    try {
      if (isStarterTagInCatalog) {
        await removeMany({ tags: [tag] });
        logInteraction("settings", "starter-tag-removed");
      } else {
        await addMany({ tags: [tag], source: "starter" });
        logInteraction("settings", "starter-tag-added");
      }
    } finally {
      setBusyAction(null);
    }
  };

  /** Colors picked but not sent yet, by category id. */
  const pendingColors = useRef(
    new Map<string, { color: string; timer: ReturnType<typeof setTimeout> }>(),
  );

  const savePendingColor = useCallback(
    (categoryId: string) => {
      const pending = pendingColors.current.get(categoryId);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingColors.current.delete(categoryId);
      void setCategoryColor({ categoryId, color: pending.color }).then(() => {
        setUnsavedColors((prev) => {
          // Picked again while this one was saving.
          if (prev[categoryId] !== pending.color) return prev;
          const next = { ...prev };
          delete next[categoryId];
          return next;
        });
      });
    },
    [setCategoryColor],
  );

  const handleColorChange = useCallback(
    (categoryId: string, color: string) => {
      logInteraction("settings", "starter-tag-category-color-changed", {
        categoryId,
      });
      setUnsavedColors((prev) => ({ ...prev, [categoryId]: color }));

      clearTimeout(pendingColors.current.get(categoryId)?.timer);
      pendingColors.current.set(categoryId, {
        color,
        timer: setTimeout(() => savePendingColor(categoryId), 500),
      });
    },
    [savePendingColor],
  );

  // Leaving the page, or closing or hiding the tab, sends what is still
  // waiting. A closing tab may not get the save out, but it is the best chance.
  useEffect(() => {
    const pending = pendingColors.current;
    const saveAll = () => {
      for (const categoryId of [...pending.keys()]) {
        savePendingColor(categoryId);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") saveAll();
    };
    window.addEventListener("pagehide", saveAll);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", saveAll);
      document.removeEventListener("visibilitychange", onVisibility);
      saveAll();
    };
  }, [savePendingColor]);

  const handleAddCustomTags = async () => {
    const tags = parsedCustomTagInput.tagsToAdd;
    if (tags.length === 0) return;

    setBusyAction("add-custom");
    try {
      await addMany({ tags, source: "custom" });
      logInteraction("settings", "custom-tags-added", {
        duplicateInCatalogCount:
          parsedCustomTagInput.duplicateTagsInCatalog.length,
        duplicateInInputCount: parsedCustomTagInput.duplicateTagsInInput.length,
        tagCount: tags.length,
      });
      setCustomTagInput("");
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDeleteCustomTag = async () => {
    if (!deleteTagCandidate) return;

    setBusyAction(`delete-custom:${deleteTagCandidate}`);
    try {
      await removeCustomTagAndDetach({ tag: deleteTagCandidate });
      logInteraction("settings", "custom-tag-deleted");
      setDeleteTagCandidate(null);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunDevSeed = async () => {
    setBusyAction("seed-dev-notes");
    setSeedError(null);
    try {
      const result = await seedDevChapterNotes({
        confirmReplace: true,
      });
      logInteraction("settings", "dev-seed-completed", {
        chapters: result.selectedChapters,
        linksCreated: result.linksCreated,
        notesCreated: result.notesCreated,
      });
      setSeedResult({
        seed: result.seed,
        selectedChapters: result.selectedChapters,
        heavyChapters: result.heavyChapters,
        notesCreated: result.notesCreated,
        verseRefsCreated: result.verseRefsCreated,
        linksCreated: result.linksCreated,
        testamentDistribution: result.testamentDistribution,
        cleanup: result.cleanup,
        usedTags: result.usedTags,
      });
    } catch (caught) {
      setSeedError(
        userFacingErrorMessage(caught, "Couldn't generate dev test notes."),
      );
    } finally {
      setBusyAction(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto">
      <motion.div
        className="mx-auto max-w-6xl px-4 py-8 space-y-6"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <TooltipButton
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                tooltip="Back to passage"
                aria-label="Back to passage"
                onClick={handleBack}
              >
                <ArrowLeft className="h-4 w-4" />
              </TooltipButton>
              <h1 className="text-2xl font-semibold tracking-tight">
                Settings
              </h1>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            Manage import/export, tags, and category colors.
          </p>
        </div>

        {isMacBrowser() ? (
          <section className="rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold">Berean for Mac</h2>
                <p className="text-xs text-muted-foreground">
                  All of Berean, in its own app on your Mac.
                </p>
              </div>
              <Button size="sm" variant="outline" asChild>
                <Link to="/download">
                  <Download aria-hidden />
                  Download for Mac
                </Link>
              </Button>
            </div>
          </section>
        ) : null}

        <ImportExportSection />

        <YearInReviewEntry />

        <section className="rounded-lg border bg-card p-5 space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Tags</h2>
            <p className="text-sm text-muted-foreground">
              Manage your custom tags and starter tag catalog. All changes save
              automatically.
            </p>
          </div>

          <CustomTagsSection
            customTags={customTags}
            customTagInput={customTagInput}
            busyAction={busyAction}
            parsedCustomTagInput={parsedCustomTagInput}
            onCustomTagInputChange={setCustomTagInput}
            onAddCustomTags={handleAddCustomTags}
            onDeleteCustomTag={setDeleteTagCandidate}
          />

          <hr className="border-border" />

          <StarterTagsSection
            selectedStarterCount={selectedStarterCount}
            catalogByTag={catalogByTag}
            draftCategoryColors={draftCategoryColors}
            busyAction={busyAction}
            onAddAll={handleAddAll}
            onAddCategory={handleAddCategory}
            onColorChange={handleColorChange}
            onToggleTag={handleToggleTag}
          />
        </section>

        <DevSeedSection
          isDev={isDev}
          busyAction={busyAction}
          seedResult={seedResult}
          error={seedError}
          onRunDevSeed={handleRunDevSeed}
        />

        <TutorialActionsSection
          busyAction={busyAction}
          onReplayMainTour={() => {
            logInteraction("settings", "tutorial-replay-started", {
              tour: "main",
            });
            startTour("main");
          }}
          onReplaySearchTour={() => {
            logInteraction("settings", "tutorial-replay-started", {
              tour: "search",
            });
            startTour("search");
          }}
        />

        <LabsSection />

        <DeleteAccountSection />

        <DesktopUpdatesSection />

        <section className="rounded-lg border border-border/60 bg-muted/30 px-4 py-3 text-center text-sm text-muted-foreground">
          <Link
            to="/privacy"
            className="underline underline-offset-4 hover:text-foreground"
          >
            Privacy Policy
          </Link>
          <span className="mx-2">·</span>
          <Link
            to="/terms"
            className="underline underline-offset-4 hover:text-foreground"
          >
            Terms of Service
          </Link>
          <span className="mx-2">·</span>
          <Link
            to="/license"
            className="underline underline-offset-4 hover:text-foreground"
          >
            License
          </Link>
        </section>
      </motion.div>

      <DeleteCustomTagDialog
        deleteTagCandidate={deleteTagCandidate}
        busyAction={busyAction}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDeleteTagCandidate(null);
          }
        }}
        onCancel={() => setDeleteTagCandidate(null)}
        onConfirm={handleConfirmDeleteCustomTag}
      />
    </div>
  );
}
