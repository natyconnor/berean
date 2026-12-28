import {
  useCallback,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { normalizeTag } from "@/lib/tag-utils";
import { cn } from "@/lib/utils";

const MAX_SUGGESTIONS = 20;

interface TagPickerProps {
  availableTags: string[];
  selectedTags: string[];
  onAddTag: (tag: string) => void;
  onRemoveTag: (tag: string) => void;
  resolveTagStyle?: (tag: string) => CSSProperties | undefined;
  inputPlaceholder?: string;
  allowCreate?: boolean;
  popoverDropdown?: boolean;
  clearInputOnEscape?: boolean;
  selectedTagBadgeClassName?: string;
  inputClassName?: string;
  /** Renders after the input on the same row (e.g. Save). Narrows the dropdown anchor when using popoverDropdown. */
  trailingSlot?: ReactNode;
}

export function TagPicker({
  availableTags,
  selectedTags,
  onAddTag,
  onRemoveTag,
  resolveTagStyle,
  inputPlaceholder = "Add tag…",
  allowCreate = false,
  popoverDropdown = false,
  clearInputOnEscape = false,
  selectedTagBadgeClassName,
  inputClassName,
  trailingSlot,
}: TagPickerProps) {
  const [input, setInput] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  /** Set by the arrow keys; null until then. */
  const [highlightedSuggestion, setHighlightedSuggestion] = useState<
    number | null
  >(null);

  const typedTag = normalizeTag(input);

  // The typed tag itself first, then tags that start with it, then the rest.
  const suggestions = useMemo(() => {
    const matches = availableTags
      .filter((tag) => !selectedTags.includes(tag))
      .map((tag) => ({ tag, lower: tag.toLowerCase() }))
      .filter(({ lower }) => lower.includes(typedTag));
    const exact = matches.filter(({ lower }) => lower === typedTag);
    const prefixed = matches.filter(
      ({ lower }) => lower !== typedTag && lower.startsWith(typedTag),
    );
    const rest = matches.filter(({ lower }) => !lower.startsWith(typedTag));
    return [...exact, ...prefixed, ...rest]
      .map(({ tag }) => tag)
      .slice(0, MAX_SUGGESTIONS);
  }, [availableTags, selectedTags, typedTag]);

  // Where new tags can be made, Enter only completes what was typed: "love"
  // must not become "beloved".
  const defaultSuggestionIndex =
    suggestions.length === 0 ||
    (allowCreate && !suggestions[0].toLowerCase().startsWith(typedTag))
      ? -1
      : 0;
  const activeSuggestionIndex =
    highlightedSuggestion === null
      ? defaultSuggestionIndex
      : Math.min(highlightedSuggestion, suggestions.length - 1);

  const resetInput = useCallback(() => {
    setInput("");
    setHighlightedSuggestion(null);
  }, [setHighlightedSuggestion, setInput]);

  const handleSelectSuggestion = useCallback(
    (tag: string) => {
      if (!selectedTags.includes(tag)) {
        onAddTag(tag);
      }
      resetInput();
    },
    [onAddTag, resetInput, selectedTags],
  );

  const handleCreateTag = useCallback(
    (rawTag: string) => {
      const tag = normalizeTag(rawTag);
      if (tag && !selectedTags.includes(tag)) {
        onAddTag(tag);
      }
      resetInput();
    },
    [onAddTag, resetInput, selectedTags],
  );

  const inputAndSuggestions = (
    <>
      <Input
        placeholder={inputPlaceholder}
        value={input}
        onChange={(event) => {
          setInput(event.target.value);
          setHighlightedSuggestion(null);
        }}
        onFocus={() => setIsFocused(true)}
        onBlur={() => {
          setTimeout(() => setIsFocused(false), 120);
        }}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            return;
          }
          if (event.key === "ArrowDown" && suggestions.length > 0) {
            event.preventDefault();
            setHighlightedSuggestion(
              (activeSuggestionIndex + 1) % suggestions.length,
            );
            return;
          }

          if (event.key === "ArrowUp" && suggestions.length > 0) {
            event.preventDefault();
            setHighlightedSuggestion(
              activeSuggestionIndex <= 0
                ? suggestions.length - 1
                : activeSuggestionIndex - 1,
            );
            return;
          }

          if (event.key === "Enter") {
            const highlighted = suggestions[activeSuggestionIndex];
            if (highlighted) {
              event.preventDefault();
              handleSelectSuggestion(highlighted);
              return;
            }

            if (allowCreate) {
              event.preventDefault();
              handleCreateTag(input);
            }
            return;
          }

          if (event.key === "," && allowCreate) {
            event.preventDefault();
            handleCreateTag(input);
            return;
          }

          if (
            event.key === "Backspace" &&
            input.length === 0 &&
            selectedTags.length > 0
          ) {
            event.preventDefault();
            onRemoveTag(selectedTags[selectedTags.length - 1]);
            return;
          }

          if (event.key === "Escape" && clearInputOnEscape) {
            resetInput();
          }
        }}
        className={cn("h-8 text-sm", inputClassName)}
      />

      {isFocused && suggestions.length > 0 && (
        <div
          className={
            popoverDropdown
              ? "absolute left-0 right-0 top-full z-50 mt-1 max-h-48 overflow-y-auto rounded-md border bg-popover p-1 shadow-lg"
              : "rounded-md border bg-popover p-1"
          }
        >
          {suggestions.map((tag, index) => (
            <button
              key={`suggestion-${tag}`}
              type="button"
              className={cn(
                "w-full rounded-sm px-2 py-1 text-left text-xs transition-colors",
                index === activeSuggestionIndex
                  ? "bg-accent text-accent-foreground"
                  : "hover:bg-accent/60",
              )}
              onMouseDown={(event) => {
                event.preventDefault();
                handleSelectSuggestion(tag);
              }}
            >
              {tag}
            </button>
          ))}
        </div>
      )}
    </>
  );

  return (
    <div className="space-y-2">
      {selectedTags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selectedTags.map((tag) => (
            <Badge
              key={tag}
              variant="outline"
              className={cn("gap-1", selectedTagBadgeClassName)}
              style={resolveTagStyle?.(tag)}
            >
              {tag}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => onRemoveTag(tag)}
                    className="hover:text-destructive"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Remove tag</TooltipContent>
              </Tooltip>
            </Badge>
          ))}
        </div>
      )}

      {trailingSlot ? (
        <div className="flex items-center gap-2">
          <div
            className={cn(
              "min-w-0 flex-1",
              popoverDropdown ? "relative" : "space-y-2",
            )}
          >
            {inputAndSuggestions}
          </div>
          <div className="flex shrink-0 items-center gap-2">{trailingSlot}</div>
        </div>
      ) : (
        <div className={popoverDropdown ? "relative" : "space-y-2"}>
          {inputAndSuggestions}
        </div>
      )}
    </div>
  );
}
