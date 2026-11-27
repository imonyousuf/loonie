import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
// demo accounts are throwaway: each one is deleted a day after it was made
crons.interval("delete old demo accounts", { hours: 1 }, internal.demo.cleanUp, {});
export default crons;
