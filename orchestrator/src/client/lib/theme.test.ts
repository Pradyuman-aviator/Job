import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { currentTheme, setTheme, useTheme } from "./theme";

describe("theme", () => {
  beforeEach(() => {
    document.documentElement.classList.remove("dark");
    localStorage.clear();
  });

  it("switches the page and remembers the choice", () => {
    const { result } = renderHook(() => useTheme());
    expect(result.current).toBe("day");
    act(() => setTheme("night"));
    expect(result.current).toBe("night");
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("job.theme")).toBe("night");
    act(() => setTheme("day"));
    expect(currentTheme()).toBe("day");
    expect(document.documentElement).not.toHaveClass("dark");
  });
});
