const express = require("express"),
  cors = require("cors"),
  { MongoClient } = require("mongodb");
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
const app = express();
app.use(
  cors({ origin: process.env.FRONTEND_ORIGIN || "http://localhost:3000" }),
);
app.use(express.json({ limit: "8kb" }));
async function main() {
  const client = new MongoClient(
    process.env.MONGODB_URI || "mongodb://localhost:27017",
  );
  await client.connect();
  const db = client.db("deepglobe_ai");
  app.post("/feedback", async (req, res) => {
    try {
      const auth = await fetch("http://127.0.0.1:8000/me", {
        headers: { Authorization: req.headers.authorization || "" },
      });
      if (!auth.ok)
        return res.status(401).json({ detail: "Authentication required" });
      const user = await auth.json();
      const message = req.body?.message;
      if (
        typeof message !== "string" ||
        !message.trim() ||
        message.length > 1000
      )
        return res.status(422).json({ detail: "Invalid feedback" });
      await db.collection("feedback").insertOne({
        user_id: user.id,
        message: message.trim(),
        timestamp: new Date(),
      });
      res.status(201).json({ saved: true });
    } catch {
      res.status(503).json({ detail: "Feedback service unavailable" });
    }
  });
  app.listen(4000, () => console.log("Feedback service on port 4000"));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
