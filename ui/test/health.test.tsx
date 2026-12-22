import { screen, waitFor } from "@testing-library/preact";
import { describe, expect, it } from "vitest";
import { fakeRobot, renderApp } from "./robot";

const strip = () => document.getElementById("health-info")?.textContent ?? "";

describe("health strip", () => {
  it("shows the robot's address over Wi-Fi", async () => {
    fakeRobot();
    renderApp("/");

    await screen.findByRole("heading", { name: "Tiny Engineer" });
    await waitFor(() => expect(strip()).toContain("IP: 192.168.1.10"));
    expect(strip()).toContain("Heap: 50% used");
  });

  it("shows the USB link for a USB-only robot", async () => {
    fakeRobot({ settings: { link_mode: "usb", wifi_configured: false, wifi_networks: [] } });
    renderApp("/");

    await screen.findByRole("heading", { name: "Tiny Engineer" });
    await waitFor(() => expect(strip()).toContain("Link: USB"));
    expect(strip()).not.toContain("IP:");
  });
});
