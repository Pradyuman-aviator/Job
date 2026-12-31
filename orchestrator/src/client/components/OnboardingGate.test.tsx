import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthBootstrapStatus } from "@/client/api";
import { OnboardingGate } from "./OnboardingGate";

vi.mock("@/client/api", () => ({ getAuthBootstrapStatus: vi.fn() }));

const account = (setupRequired: boolean) =>
  vi.mocked(getAuthBootstrapStatus).mockResolvedValue({
    setupRequired,
  } as never);
const visit = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <OnboardingGate />
      <Routes>
        <Route path="/" element={<div>today</div>} />
        <Route path="/onboarding" element={<div>onboarding</div>} />
        <Route path="*" element={<div>page</div>} />
      </Routes>
    </MemoryRouter>,
  );

describe("OnboardingGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    account(false);
  });

  it.each([
    "/overview",
    "/design-resume",
    "/jobs/ready",
    "/settings",
  ])("opens %s without asking for a model or a JobOps resume", async (path) => {
    visit(path);
    await waitFor(() => expect(getAuthBootstrapStatus).toHaveBeenCalled());
    expect(await screen.findByText("page")).toBeInTheDocument();
  });

  it("sends a new install to create its account", async () => {
    account(true);
    visit("/overview");
    expect(await screen.findByText("onboarding")).toBeInTheDocument();
  });

  it("stays on account setup until there is an account", async () => {
    account(true);
    visit("/onboarding");
    await waitFor(() => expect(getAuthBootstrapStatus).toHaveBeenCalled());
    expect(screen.getByText("onboarding")).toBeInTheDocument();
  });

  it("leaves the old setup steps once there is an account", async () => {
    visit("/onboarding");
    expect(await screen.findByText("today")).toBeInTheDocument();
  });

  it.each([
    "/sign-in",
    "/sso/callback/google",
  ])("does not check anything on %s", (path) => {
    visit(path);
    expect(screen.getByText("page")).toBeInTheDocument();
    expect(getAuthBootstrapStatus).not.toHaveBeenCalled();
  });
});
