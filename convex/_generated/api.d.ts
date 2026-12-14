/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as assistantTools from "../assistantTools.js";
import type * as auth from "../auth.js";
import type * as http from "../http.js";
import type * as mindmaps from "../mindmaps.js";
import type * as pdfFiles from "../pdfFiles.js";
import type * as sharing from "../sharing.js";
import type * as sites from "../sites.js";
import type * as tabs from "../tabs.js";
import type * as users from "../users.js";
import type * as whiteboards from "../whiteboards.js";
import type * as workspace from "../workspace.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  assistantTools: typeof assistantTools;
  auth: typeof auth;
  http: typeof http;
  mindmaps: typeof mindmaps;
  pdfFiles: typeof pdfFiles;
  sharing: typeof sharing;
  sites: typeof sites;
  tabs: typeof tabs;
  users: typeof users;
  whiteboards: typeof whiteboards;
  workspace: typeof workspace;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
