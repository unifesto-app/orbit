import { test } from "node:test";
import assert from "node:assert/strict";
import { objectionable } from "./words.ts";

test("listed words are caught: plain, any case, leetspeak, accents, stretched, hidden, inside a sentence", () => {
  for (const s of ["fuck", "FUCK off", "Sh1t happens", "a55hole", "fück", "fuuuuck", "fuck1ng", "chutiya", "CHUTIYA", "madarch0d", "lanja", "Modda", "p00ku",
    "hi, @sshole", "@lanja_99", "wh0re", "$lut", "f​uck", "fuck@gmail.com", "sh!t", "b!tch", "fuckyou"])
    assert.equal(objectionable(s), true, s);
});

test("real names and words with a listed word inside are left alone", () => {
  for (const s of ["Dikshit", "Scunthorpe", "Shitij Rao", "assistant", "Hancock", "Cockburn", "Dick Van Dyke", "Randi", "Niki Lauda", "Lund", "Munda", "Gudda",
    "Sussex", "Penistone", "Matsushita", "Kuntal", "Lanjewar", "Shiitake", "Shittu", "Chutney", "Building a climbing gym app", "@climber", "9876543210",
    "+91 71717 55555", "class of 2024", "Poorn", "Pakki", "pakki dosa", "Kikke", "Loddu", "Ganddu", "hi!", "wow!", "Hello!!!", "riya@gmail.com", "भारत", "రాము"])
    assert.equal(objectionable(s), false, s);
});

test("one field never joins another: a label \"Chu\" and a value \"t\" are two words", () => {
  assert.equal(["Chu", "t"].some(objectionable), false);
});
