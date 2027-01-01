import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  HOME_PAGE_CLOSING,
  HOME_PAGE_FEATURES,
  HOME_PAGE_INTRO,
} from "../../../shared/home-page-copy";
import { HomePageAbout } from "./home-page-about";

describe("HomePageAbout", () => {
  it("shows every section in order, with a described screenshot per feature", () => {
    render(<HomePageAbout action={null} />);

    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual([
      HOME_PAGE_INTRO.title,
      ...HOME_PAGE_FEATURES.map((feature) => feature.title),
      HOME_PAGE_CLOSING.title,
    ]);
    const images = screen.getAllByRole("img");
    expect(images).toHaveLength(HOME_PAGE_FEATURES.length);
    for (const image of images) expect(image).toHaveAccessibleName();
  });

  it("ends with the way in, the GitHub link and the ESV notice", () => {
    render(<HomePageAbout action={<button type="button">Go in</button>} />);

    expect(screen.getByRole("button", { name: "Go in" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "on GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/natyconnor/berean/issues",
    );
    expect(screen.getByText(/ESV® Bible/)).toBeInTheDocument();
  });

  it("opens a screenshot larger when clicked, and closes it again", async () => {
    const user = userEvent.setup();
    render(<HomePageAbout action={null} />);

    await user.click(
      screen.getByRole("button", { name: /^Enlarge screenshot: Psalm 1/ }),
    );
    expect(screen.getByRole("dialog", { name: /^Psalm 1/ })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
