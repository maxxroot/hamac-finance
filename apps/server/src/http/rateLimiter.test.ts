import { describe, expect, it } from "vitest";
import { networkKey, RateLimiter } from "./rateLimiter";

describe("compteurs de tentatives", () => {
  it("allow compte chaque essai ; blocked lit sans compter ; la fenêtre expire", () => {
    let now = 0;
    const l = new RateLimiter(2, 1000, () => now);
    expect(l.blocked("k")).toBe(false);
    expect(l.allow("k")).toBe(true);
    expect(l.blocked("k")).toBe(false);
    expect(l.allow("k")).toBe(true);
    expect(l.blocked("k")).toBe(true);
    expect(l.allow("k")).toBe(false);
    now = 1001;
    expect(l.blocked("k")).toBe(false);
    expect(l.allow("k")).toBe(true);
  });

  it("mémoire bornée : au-delà du plafond, les clés les plus anciennes partent", () => {
    const l = new RateLimiter(1, 60_000);
    for (let i = 0; i < 60_000; i++) l.hit(`k${i}`);
    expect(l.blocked("k0")).toBe(false);
    expect(l.blocked("k59999")).toBe(true);
  });
});

describe("clé d'adresse", () => {
  it("IPv4 et IPv4 encapsulée : l'adresse elle-même", () => {
    expect(networkKey("203.0.113.7")).toBe("203.0.113.7");
    expect(networkKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("IPv6 : tout le réseau /64 partage un compteur", () => {
    expect(networkKey("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(networkKey("2001:0db8:0001:0002:ffff:ffff:ffff:ffff")).toBe("2001:db8:1:2::/64");
    expect(networkKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(networkKey("::1")).toBe("0:0:0:0::/64");
    expect(networkKey("64:ff9b::1.2.3.4")).toBe("64:ff9b:0:0::/64");
  });

  it("valeur qui n'est pas une adresse : gardée telle quelle", () => {
    expect(networkKey("local")).toBe("local");
  });
});
