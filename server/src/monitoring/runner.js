import Service from "../models/Service.js";
import { runAndRecordCheck } from "./recordCheck.js";

const POLL_INTERVAL_MS = 15_000;
const MAX_CHECKS_PER_CYCLE = 5;

export function createMonitor(io) {
  let timer;
  let running = false;

  async function runDueChecks() {
    if (running) return;
    running = true;
    try {
      const dueServices = await Service.find({
        active: true,
        nextCheckAt: { $lte: new Date() }
      })
        .sort({ nextCheckAt: 1 })
        .limit(MAX_CHECKS_PER_CYCLE);

      await Promise.all(
        dueServices.map((service) =>
          runAndRecordCheck(service, io, { source: "scheduled" }).catch((error) =>
            console.error(`Check failed for ${service.name}:`, error.message)
          )
        )
      );
    } finally {
      running = false;
    }
  }

  return {
    start() {
      timer = setInterval(() => {
        runDueChecks().catch((error) => console.error("Monitor cycle failed:", error));
      }, POLL_INTERVAL_MS);
      timer.unref();
      runDueChecks().catch((error) => console.error("Initial monitor cycle failed:", error));
    },
    stop() {
      if (timer) clearInterval(timer);
    },
    runDueChecks
  };
}
