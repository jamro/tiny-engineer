import { screen, waitFor, within } from "@testing-library/preact";
import { describe, expect, it } from "vitest";
import { fakeRobot, renderApp } from "./robot";

describe("microphone extension", () => {
  it("hides microphone details while the toggle is off", async () => {
    fakeRobot();
    renderApp("/extensions");

    await screen.findByRole("heading", { name: "Microphone" });
    expect(screen.queryByRole("radiogroup", { name: "Microphone data pin" })).toBeNull();
    expect(screen.queryByText(/3\.3 V/)).toBeNull();
    expect(screen.queryByText("mic.down")).toBeNull();
  });

  it("posts both pins from the extensions page", async () => {
    const robot = fakeRobot();
    const { user, click } = renderApp("/extensions");
    const enables = await screen.findAllByLabelText("Enable extension");

    await user.click(enables[1]);

    const data = screen.getByRole("radiogroup", { name: "Microphone data pin" });
    const button = screen.getByRole("radiogroup", { name: "Microphone button pin" });

    await user.click(within(data).getByRole("radio", { name: "GP21" }));
    await user.click(within(button).getByRole("radio", { name: "GP20" }));
    expect(screen.getByText(/3\.3 V/)).toBeTruthy();
    expect(screen.getByText(/SEL to ground/)).toBeTruthy();
    expect(screen.getByText("mic.down")).toBeTruthy();
    expect(screen.getByText("mic.up")).toBeTruthy();

    await click("Save");
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Extensions saved."));
    expect(robot.lastPost("/settings")?.json).toEqual({
      mic: true,
      mic_data_pin: 21,
      mic_ptt_pin: 20,
    });
  });

  it("keeps the microphone off the config page", async () => {
    fakeRobot();
    renderApp("/config");

    await screen.findByLabelText("Hostname");
    expect(screen.queryByRole("heading", { name: "Microphone" })).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Microphone data pin" })).toBeNull();
  });
});
