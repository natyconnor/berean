import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LampLight } from "./lamp-light";

function stubMedia(matches: (query: string) => boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: matches(query),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LampLight", () => {
  it("lights up under the mouse and goes out when it leaves the page", () => {
    stubMedia((query) => query.includes("pointer: fine"));
    const { container } = render(<LampLight />);
    const light = container.firstElementChild as HTMLElement;
    expect(light).not.toHaveAttribute("data-lit");

    fireEvent(
      window,
      Object.assign(
        new MouseEvent("pointermove", { clientX: 40, clientY: 60 }),
        {
          pointerType: "mouse",
        },
      ),
    );
    expect(light).toHaveAttribute("data-lit");
    expect(light.style.getPropertyValue("--lamp-x")).toBe("40px");
    expect(light.style.getPropertyValue("--lamp-y")).toBe("60px");

    fireEvent(document.documentElement, new MouseEvent("pointerleave"));
    expect(light).not.toHaveAttribute("data-lit");
  });

  it("is absent where there is no mouse", () => {
    stubMedia(() => false);
    const { container } = render(<LampLight />);
    expect(container).toBeEmptyDOMElement();
  });
});
