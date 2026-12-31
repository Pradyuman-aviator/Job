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

    render(
      <MemoryRouter initialEntries={["/overview"]}>
        <OnboardingGate />
        <Routes>
          <Route path="/overview" element={<div>overview</div>} />
          <Route path="/onboarding" element={<div>onboarding</div>} />
        </Routes>
      </MemoryRouter>,
      { wrapper: createWrapper() },
    );

    expect(await screen.findByText("onboarding")).toBeInTheDocument();
  });

  it("does not redirect when the user is already on onboarding", () => {
    vi.mocked(useOnboardingStatus).mockReturnValue({
      checking: false,
      complete: false,
    } as any);

    render(
      <MemoryRouter initialEntries={["/onboarding"]}>
        <OnboardingGate />
        <Routes>
          <Route path="/onboarding" element={<div>onboarding</div>} />
        </Routes>
      </MemoryRouter>,
      { wrapper: createWrapper() },
    );

    expect(screen.getByText("onboarding")).toBeInTheDocument();
  });

  it("does not check onboarding while the user is on sign-in", () => {
    render(
      <MemoryRouter initialEntries={["/sign-in"]}>
        <OnboardingGate />
        <Routes>
          <Route path="/sign-in" element={<div>sign-in</div>} />
        </Routes>
      </MemoryRouter>,
      { wrapper: createWrapper() },
    );

    expect(screen.getByText("sign-in")).toBeInTheDocument();
    expect(useOnboardingStatus).not.toHaveBeenCalled();
  });

  it("does not check onboarding while an SSO callback is being completed", () => {
    render(
      <MemoryRouter initialEntries={["/sso/callback/google"]}>
        <OnboardingGate />
        <Routes>
          <Route
            path="/sso/callback/:provider"
            element={<div>sso-callback</div>}
          />
          <Route path="/sign-in" element={<div>sign-in</div>} />
          <Route path="/onboarding" element={<div>onboarding</div>} />
        </Routes>
      </MemoryRouter>,
      { wrapper: createWrapper() },
    );

    expect(screen.getByText("sso-callback")).toBeInTheDocument();
    expect(screen.queryByText("sign-in")).not.toBeInTheDocument();
    expect(screen.queryByText("onboarding")).not.toBeInTheDocument();
    expect(useOnboardingStatus).not.toHaveBeenCalled();
  });

  it("does not redirect once onboarding is complete", async () => {
    vi.mocked(useOnboardingStatus).mockReturnValue({
      checking: false,
      complete: true,
    } as any);

    render(
      <MemoryRouter initialEntries={["/overview"]}>
        <OnboardingGate />
        <Routes>
          <Route path="/overview" element={<div>overview</div>} />
          <Route path="/onboarding" element={<div>onboarding</div>} />
        </Routes>
      </MemoryRouter>,
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(useOnboardingStatus).toHaveBeenCalled();
    });
    expect(screen.getByText("overview")).toBeInTheDocument();
    expect(screen.queryByText("onboarding")).not.toBeInTheDocument();
  });

  it("allows Resume Studio only while the resume step is next", async () => {
    vi.mocked(useOnboardingStatus).mockReturnValue({
      checking: false,
      complete: false,
      nextRequirementId: "resume",
    } as any);

    render(
      <MemoryRouter initialEntries={["/design-resume"]}>
        <OnboardingGate />
        <Routes>
          <Route path="/design-resume" element={<div>resume studio</div>} />
          <Route path="/onboarding" element={<div>onboarding</div>} />
        </Routes>
      </MemoryRouter>,
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(useOnboardingStatus).toHaveBeenCalled());
    expect(screen.getByText("resume studio")).toBeInTheDocument();
    expect(screen.queryByText("onboarding")).not.toBeInTheDocument();
  });

  it("sends brand-new installs to onboarding before auth redirects", async () => {
    const { getAuthBootstrapStatus } = await import("@client/api");
    vi.mocked(getAuthBootstrapStatus).mockResolvedValueOnce({
      setupRequired: true,
    });

    render(
      <MemoryRouter initialEntries={["/overview"]}>
        <OnboardingGate />
        <Routes>
          <Route path="/overview" element={<div>overview</div>} />
          <Route path="/onboarding" element={<div>onboarding</div>} />
        </Routes>
      </MemoryRouter>,
      { wrapper: createWrapper() },
    );

    expect(await screen.findByText("onboarding")).toBeInTheDocument();
    expect(useOnboardingStatus).not.toHaveBeenCalled();
  });
});
