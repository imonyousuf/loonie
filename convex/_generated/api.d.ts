/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as auth from "../auth.js";
import type * as bills from "../bills.js";
import type * as crons from "../crons.js";
import type * as debts from "../debts.js";
import type * as demo from "../demo.js";
import type * as fund from "../fund.js";
import type * as http from "../http.js";
import type * as lib_categories from "../lib/categories.js";
import type * as lib_csvStatement from "../lib/csvStatement.js";
import type * as lib_dates from "../lib/dates.js";
import type * as lib_fingerprint from "../lib/fingerprint.js";
import type * as lib_money from "../lib/money.js";
import type * as lib_pdfStatement from "../lib/pdfStatement.js";
import type * as lib_recurring from "../lib/recurring.js";
import type * as lib_split from "../lib/split.js";
import type * as lib_statementDates from "../lib/statementDates.js";
import type * as paycheques from "../paycheques.js";
import type * as profile from "../profile.js";
import type * as transactions from "../transactions.js";
import type * as util from "../util.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  auth: typeof auth;
  bills: typeof bills;
  crons: typeof crons;
  debts: typeof debts;
  demo: typeof demo;
  fund: typeof fund;
  http: typeof http;
  "lib/categories": typeof lib_categories;
  "lib/csvStatement": typeof lib_csvStatement;
  "lib/dates": typeof lib_dates;
  "lib/fingerprint": typeof lib_fingerprint;
  "lib/money": typeof lib_money;
  "lib/pdfStatement": typeof lib_pdfStatement;
  "lib/recurring": typeof lib_recurring;
  "lib/split": typeof lib_split;
  "lib/statementDates": typeof lib_statementDates;
  paycheques: typeof paycheques;
  profile: typeof profile;
  transactions: typeof transactions;
  util: typeof util;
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
