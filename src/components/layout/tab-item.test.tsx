import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Reorder } from "framer-motion";
import { expect, it, vi } from "vitest";

import { TabItem } from "./tab-item";

it("puts only the tab's own buttons in the focus order", async () => {
  const user = userEvent.setup();
  const tabs = [
    { id: "john-1", passageId: "John-1", label: "John 1" },
    { id: "john-2", passageId: "John-2", label: "John 2" },
  ];
  render(
    <Reorder.Group as="div" axis="x" values={tabs} onReorder={vi.fn()}>
      {tabs.map((tab) => (
        <TabItem
          key={tab.id}
          tab={tab}
          isActive={tab.id === "john-1"}
          onActivate={vi.fn()}
          onClose={vi.fn()}
        />
      ))}
    </Reorder.Group>,
  );

  for (const name of ["John 1", "Close John 1", "John 2", "Close John 2"]) {
    await user.tab();
    expect(screen.getByRole("button", { name })).toHaveFocus();
  }
});
