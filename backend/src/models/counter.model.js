import mongoose from "mongoose";

const counterSchema = new mongoose.Schema({
  _id: String,
  seq: { type: Number, default: 0 },
});

const Counter = mongoose.model("Counter", counterSchema);

async function getNextId(name) {
  const doc = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  return doc.seq;
}

async function ensureCounterAtLeast(name, minSeq) {
  return Counter.findOneAndUpdate(
    { _id: name },
    { $max: { seq: minSeq } },
    { returnDocument: "after", upsert: true },
  );
}

export { Counter, getNextId, ensureCounterAtLeast };
export default Counter;
