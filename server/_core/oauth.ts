import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import type { Express, Request, Response } from "express";
import * as db from "../db";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";

function getQueryParam(req: Request, key: string): string | undefined {
  const value = req.query[key];
  return typeof value === "string" ? value : undefined;
}

export function registerOAuthRoutes(app: Express) {
  app.get("/api/oauth/callback", async (req: Request, res: Response) => {
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");

    if (!code || !state) {
      res.status(400).json({ error: "code and state are required" });
      return;
    }

    // Detailed logging for debugging
    let decodedRedirectUri = "(decode failed)";
    try { decodedRedirectUri = Buffer.from(state, "base64").toString("utf8"); } catch {}
    console.log("[OAuth] Callback received:", {
      codeLength: code.length,
      codePrefix: code.substring(0, 10) + "...",
      decodedRedirectUri,
      host: req.headers.host,
      forwardedProto: req.headers["x-forwarded-proto"],
      origin: req.headers.origin,
    });

    try {
      const tokenResponse = await sdk.exchangeCodeForToken(code, state);
      const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);

      if (!userInfo.openId) {
        res.status(400).json({ error: "openId missing from user info" });
        return;
      }

      await db.upsertUser({
        openId: userInfo.openId,
        name: userInfo.name || null,
        email: userInfo.email ?? null,
        loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
        lastSignedIn: new Date(),
      });

      const sessionToken = await sdk.createSessionToken(userInfo.openId, {
        name: userInfo.name || "",
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });

      console.log("[OAuth] Login successful for openId:", userInfo.openId);
      res.redirect(302, "/");
    } catch (error: any) {
      const errMsg = error?.response?.data?.message || error?.message || String(error);
      console.error("[OAuth] Callback failed:", errMsg);
      console.error("[OAuth] Full error:", JSON.stringify({
        status: error?.response?.status,
        data: error?.response?.data,
        message: error?.message,
      }));
      res.status(500).json({ error: "OAuth callback failed", detail: errMsg });
    }
  });
}
