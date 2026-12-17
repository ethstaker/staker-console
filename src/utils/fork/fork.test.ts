import { describe, it, expect } from "vitest";

import { isForkVersionActive } from ".";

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
