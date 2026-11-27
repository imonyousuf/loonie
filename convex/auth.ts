import { Anonymous } from "@convex-dev/auth/providers/Anonymous";
import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";

/* Email and password for real accounts. The anonymous provider is only for the demo: it gives a visitor a
   throwaway account filled with sample data, which a scheduled job deletes a day later. */
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Password({
      profile(params) {
        const email = String(params.email ?? "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) throw new ConvexError("Enter a valid email address.");
        return { email };
      },
      validatePasswordRequirements(password: string) {
        if (!password || password.length < 8) throw new ConvexError("Use a password of at least 8 characters.");
        if (password.length > 200) throw new ConvexError("That password is too long.");
      },
    }),
    Anonymous,
  ],
});
