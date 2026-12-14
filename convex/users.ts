import { query, mutation } from "./_generated/server";
import { requireUser } from "./auth";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** Get a user by their WorkOS ID. */
export const getByWorkosId = query({
  args: { workosId: v.string() },
  handler: async (ctx, args) => {
    await requireUser(ctx, args.workosId);
    return await ctx.db
      .query("users")
      .withIndex("by_workos_id", (q) => q.eq("workosId", args.workosId))
      .first();
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

/** Upsert a user from WorkOS profile data. Returns the user document ID. */
export const upsert = mutation({
  args: {
    workosId: v.string(),
    email: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    profilePictureUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx, args.workosId);
    const existing = await ctx.db
      .query("users")
      .withIndex("by_workos_id", (q) => q.eq("workosId", args.workosId))
      .first();

    let userId: string;
    let userDocId: Id<"users">;

    if (existing) {
      await ctx.db.patch(existing._id, {
        email: args.email,
        firstName: args.firstName,
        lastName: args.lastName,
        profilePictureUrl: args.profilePictureUrl,
      });
      userId = existing.workosId;
      userDocId = existing._id;
    } else {
      userDocId = await ctx.db.insert("users", args);
      userId = args.workosId;
    }

    // Ensure a workspace exists for this user
    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();

    if (!workspace) {
      await ctx.db.insert("workspaces", {
        userId,
        activeTabId: null,
        openTabIds: [],
        folders: [],
        viewMode: "editor",
        theme: "dark",
        fileTreeOpen: true,
        settings: {
          fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
          fontSize: 14,
          lineHeight: 1.7,
          tabSize: 2,
          editorMargin: 24,
          accentColor: "#7c3aed",
          hideMdExtensions: false,
          spellCheck: true,
          autoPunctuation: true,
          suggestCorrectionsOnDoubleTap: true,
          themeMode: "dark",
        },
        profiles: [{ id: "default", name: "Personal" }],
        activeProfileId: "default",
      });
    }

    return userDocId;
  },
});

export const setAvatar = mutation({
  args: { avatar: v.string() },
  handler: async (ctx, {avatar}) => {
    const {subject} = await requireUser(ctx);
    if (avatar && (avatar.length > 64000 || !/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(avatar))) throw new Error("Invalid image");
    const user = await ctx.db.query("users").withIndex("by_workos_id", q => q.eq("workosId", subject)).unique();
    if (!user) throw new Error("Missing profile");
    await ctx.db.patch(user._id, {avatar: avatar || undefined});
  },
});

export const configureMcp = mutation({
  args: { workspace: v.string(), read: v.boolean(), write: v.boolean(), graph: v.boolean(), link: v.boolean(), profile: v.boolean() },
  handler: async (ctx, permissions) => {
    const {subject} = await requireUser(ctx);
    const user = await ctx.db.query("users").withIndex("by_workos_id", q => q.eq("workosId", subject)).unique();
    if (!user) throw new Error("Missing profile");
    await ctx.db.patch(user._id, {mcp: permissions});
  },
});
