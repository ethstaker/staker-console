import { describe, it, expect } from "vitest";

import { getActiveForkVersion, isForkVersionActive } from ".";

describe("isForkVersionActive", () => {
  it("is active once the network reaches the fork", () => {
    expect(isForkVersionActive("0x80000910", "80000910")).toBe(true);
    expect(isForkVersionActive("0x07000000", "07000000")).toBe(true);
  });

  it("stays active after later forks", () => {
    expect(isForkVersionActive("0x90000910", "80000910")).toBe(true);
    expect(isForkVersionActive("0x08000000", "07000000")).toBe(true);
  });

  it("is inactive before the fork", () => {
    expect(isForkVersionActive("0x70000910", "80000910")).toBe(false);
    expect(isForkVersionActive("0x06000000", "07000000")).toBe(false);
  });

  it("is inactive for malformed versions", () => {
    expect(isForkVersionActive("", "80000910")).toBe(false);
    expect(isForkVersionActive("0x800009", "80000910")).toBe(false);
    expect(isForkVersionActive("0xzz000910", "80000910")).toBe(false);
  });
});

describe("getActiveForkVersion", () => {
  const fork = {
    previous_version: "0x70000910",
    current_version: "0x80000910",
    epoch: "132352",
  };

  it("uses the previous version while the fork is scheduled", () => {
    expect(getActiveForkVersion(fork, 132351)).toBe("0x70000910");
  });

  it("uses the current version from the fork epoch on", () => {
    expect(getActiveForkVersion(fork, 132352)).toBe("0x80000910");
    expect(getActiveForkVersion(fork, 200000)).toBe("0x80000910");
  });

  it("gates builder support on the active version", () => {
    expect(
      isForkVersionActive(getActiveForkVersion(fork, 132351), "80000910"),
    ).toBe(false);
    expect(
      isForkVersionActive(getActiveForkVersion(fork, 132352), "80000910"),
    ).toBe(true);
  });
});
