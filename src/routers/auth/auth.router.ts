import express, { Router, Request, Response, NextFunction } from "express";
import passport from "passport";
import jwt from "jsonwebtoken";
import { ENV, GOOGLE_CLIENT_IDS, MAIN_FRONTEND_URL } from "../../../config";
import { logger } from "../../utils/logger";
import { userApi } from "../../mongo/api/user";
import { defaultSetings, User } from "../../interfaces/user";

const { OAuth2Client } = require("google-auth-library");
const client = new OAuth2Client();

const httpOnly = !ENV.IS_DEV;

export const authRouter: Router = express.Router();

authRouter.post("/google-auth", async (req, res) => {
  const { credential } = req.body;
  try {
    // Only accept tokens issued for our own OAuth clients, not whatever client_id the request claims.
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: GOOGLE_CLIENT_IDS,
    });
    const payload = ticket.getPayload();
    let user = await userApi.getUserByEmail(payload.email);

    if (!user) {
      // Create a new user if none exists
      const newUser: User = {
        name: payload.name!,
        email: payload.email!,
        picture: payload.picture,
        settings: defaultSetings,
        createdAt: new Date(),
      };
      user = await userApi.addUser(newUser);
    }

    // The user's _id goes into the signed token: the admin check reads it from there
    const token = jwt.sign(
      { user: { _id: (user as any)._id.toString(), email: user.email } },
      ENV.JWT_SECRET || "",
      { expiresIn: "30d" }
    );

    // 20 days
    const time = 1000 * 60 * 60 * 24 * 20;
    res
      .status(200)
      .cookie("jwtToken", token, {
        httpOnly,
        expires: new Date(Date.now() + time),
      })
      .cookie("userId", (user as any)._id.toString(), {
        httpOnly,
        expires: new Date(Date.now() + time),
      })
      .json({ user });
  } catch (err) {
    res.status(400).json({ err });
  }
});

// Middleware to log all requests to authRouter
authRouter.use((req: Request, res: Response, next: NextFunction) => {
  // No body: it holds the Google credential
  logger.info("Incoming request", {
    method: req.method,
    path: req.path,
  });
  next();
});

authRouter.get(
  "/google",
  (req: Request, res: Response, next: NextFunction) => {
    logger.info("Initiating Google authentication");
    next();
  },
  passport.authenticate("google", { scope: ["profile", "email"] })
);

authRouter.get(
  "/google/callback",
  passport.authenticate("google", { failureRedirect: "/login" }),
  (req: Request, res: Response) => {
    if (!req.user) {
      logger.info("Authentication failed: req.user is undefined");
      return res.status(500).send("Authentication error");
    }

    try {
      // Create JWT token and log it
      const token = jwt.sign({ user: req.user }, ENV.JWT_SECRET || "", { expiresIn: "30d" });

      // Extract and log user ID
      const userId = (req.user as any)._id.toString();

      if (ENV.IS_DEV) {
        // Set cookies with the token and user ID
        res.cookie("jwtToken", token, {
          secure: false, // Set to true if using HTTPS
          sameSite: "lax",
          maxAge: 1000 * 60 * 60 * 24 * 30,
          path: "/",
        });

        res.cookie("userId", userId, {
          secure: false, // Set to true if using HTTPS
          sameSite: "lax",
          maxAge: 1000 * 60 * 60 * 24 * 30,
          path: "/",
        });
      } else {
        // Set cookies with the token and user ID
        res.cookie("jwtToken", token, {
          maxAge: 1000 * 60 * 60 * 24 * 30,
          // httpOnly: false,
          secure: true,
          path: "/",
          sameSite: "none",
          domain: ".dudahero.org",
        });

        res.cookie("userId", userId, {
          maxAge: 1000 * 60 * 60 * 24 * 30,
          // httpOnly: false,
          secure: true,
          path: "/",
          sameSite: "none",
          domain: ".dudahero.org",
        });
      }

      res.redirect(MAIN_FRONTEND_URL);
    } catch (error) {
      logger.info("Error during cookie setting or redirection", { error });
      res.status(500).send("Authentication error");
    }
  }
);

authRouter.get("/logout", (req: Request, res: Response, next: NextFunction) => {
  req.logout(function (err) {
    if (err) {
      logger.info("Logout error", { error: err });
      return next(err);
    }

    res.clearCookie("jwtToken");
    res.clearCookie("userId");
    res.redirect(MAIN_FRONTEND_URL);
  });
});
