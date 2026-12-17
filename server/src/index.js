import "dotenv/config";
import { createServer } from "node:http";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { createApp } from "./app.js";
import { getClientOrigins } from "./cors.js";
import { createMonitor } from "./monitoring/runner.js";

const port = Number(process.env.PORT) || 5000;
const mongoUri = process.env.MONGODB_URI;

if (!mongoUri) {
  console.error("MONGODB_URI is required. Copy .env.example to .env and configure MongoDB.");
  process.exit(1);
}

try {
  await mongoose.connect(mongoUri);
  const app = createApp();
  const server = createServer(app);
  const io = new Server(server, {
    cors: { origin: getClientOrigins() }
  });
  app.set("io", io);
  const monitor = createMonitor(io);
  server.listen(port, "127.0.0.1", () => console.log(`Pulsewatch API listening on http://localhost:${port}`));
  monitor.start();

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, async () => {
      monitor.stop();
      await mongoose.disconnect();
      server.close(() => process.exit(0));
    });
  }
} catch (error) {
  console.error("Could not start Pulsewatch:", error.message);
  process.exit(1);
}
