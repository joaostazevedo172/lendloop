/* eslint-disable */
  /**
   * Generated `api` utility.
   *
   * THIS CODE IS AUTOMATICALLY GENERATED.
   *
   * To regenerate, run `npx convex dev`.
   * @module
   */
  
  import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";
  import type * as automation from "../automation.js";
import type * as http from "../http.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_dates from "../lib/dates.js";
import type * as lib_domain from "../lib/domain.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_hmac from "../lib/hmac.js";
import type * as lib_loanState from "../lib/loanState.js";
import type * as lib_privacy from "../lib/privacy.js";
import type * as loans from "../loans.js";
import type * as moderation from "../moderation.js";
import type * as notifications from "../notifications.js";
import type * as tools from "../tools.js";
import type * as users from "../users.js";

  /**
   * A utility for referencing Convex functions in your app's API.
   *
   * Usage:
   * ```js
   * const myFunctionReference = api.myModule.myFunction;
   * ```
   */
  declare const fullApi: ApiFromModules<{
    "automation": typeof automation,
"http": typeof http,
"lib/audit": typeof lib_audit,
"lib/auth": typeof lib_auth,
"lib/dates": typeof lib_dates,
"lib/domain": typeof lib_domain,
"lib/errors": typeof lib_errors,
"lib/hmac": typeof lib_hmac,
"lib/loanState": typeof lib_loanState,
"lib/privacy": typeof lib_privacy,
"loans": typeof loans,
"moderation": typeof moderation,
"notifications": typeof notifications,
"tools": typeof tools,
"users": typeof users,
  }>;
  export declare const api: FilterApi<typeof fullApi, FunctionReference<any, "public">>;
  export declare const internal: FilterApi<typeof fullApi, FunctionReference<any, "internal">>;
  