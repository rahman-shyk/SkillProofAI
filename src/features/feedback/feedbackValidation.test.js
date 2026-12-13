import assert from "node:assert/strict";
import test from "node:test";
import { checkFeedback, feedbackWordCount } from "./feedbackValidation.js";

const safeLongFeedback = [
  "Your solution is clearly organized and demonstrates careful attention to the task requirements.",
  "The separation of responsibilities makes the main flow easy to follow.",
  "For your next project, consider adding focused tests around edge cases and documenting assumptions.",
  "These steps can make future changes easier to validate and maintain.",
].join(" ");

test("counts words and warns when feedback is shorter than forty words", () => {
  assert.equal(feedbackWordCount("One two three"), 3);
  assert.deepEqual(checkFeedback("A short, constructive note."), ["Shorter than 40 words."]);
});

test("warns about percentages and scores out of ten", () => {
  assert.ok(checkFeedback(`${safeLongFeedback} Your result was 82%.`).includes("Contains a percentage or numeric score."));
  assert.ok(checkFeedback(`${safeLongFeedback} You earned 8/10.`).includes("Contains a percentage or numeric score."));
});

test("warns about hiring decisions and email addresses", () => {
  assert.ok(checkFeedback(`${safeLongFeedback} We will reject this.`).includes("Contains hiring-decision language."));
  assert.ok(checkFeedback(`${safeLongFeedback} Contact reviewer@example.com.`).includes("Contains an email address."));
});

test("does not warn on forty-plus words of neutral actionable feedback", () => {
  assert.ok(feedbackWordCount(safeLongFeedback) >= 40);
  assert.deepEqual(checkFeedback(safeLongFeedback), []);
});
