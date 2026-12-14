import express from "express";

// A small in-memory sliding window limiter. The server runs as one process, so memory is enough.
export const createRateLimiter = (limit: number, windowMs: number) => {
  const hits = new Map<string, number[]>();

  // True when this key may go on; records the hit
  return (key: string) => {
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((time) => now - time < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    // Keep the map from growing without end
    if (hits.size > 10000) {
      hits.forEach((times, k) => {
        if (!times.some((time) => now - time < windowMs)) hits.delete(k);
      });
    }
    return true;
  };
};

// The visitor's address. Behind Cloudflare or a reverse proxy the socket address is the proxy's.
export const clientIp = (req: express.Request) =>
  (req.headers["cf-connecting-ip"] as string) ||
  ((req.headers["x-forwarded-for"] as string) || "").split(",")[0].trim() ||
  req.socket.remoteAddress ||
  "unknown";
