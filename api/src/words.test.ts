import { test } from "node:test";
import assert from "node:assert/strict";
import { cantAsk, objectionable } from "./words.ts";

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

test("a host can't ask for what Orbit keeps from them", () => {
  for (const s of [
    "Phone", "Your phone number?", "Mobile", "Mobile no.", "WhatsApp number", "Contact number", "Emergency contact number", "Email", "E-mail address", "Gmail", "Instagram", "Your Insta handle", "What's your number?", "LinkedIn profile", "Discord username", "Follow us, then share your Instagram handle",
    "Password", "OTP", "UPI PIN", "Card number", "Bank account", "Bank details", "Account number", "IFSC", "UPI ID", "GPay number",
    "Aadhaar", "aadhar no", "Adhaar", "PAN", "What's your PAN?", "pan card", "Passport number", "Driving licence", "Voter ID", "College ID number", "GSTIN",
    "Religion", "Are you Hindu?", "Caste", "Political views", "Politics", "Who did you vote for?", "Sexuality", "Are you gay?", "LGBTQ+?",
    "Any health conditions?", "Medical history", "Do you have a disability?", "Are you pregnant?", "Blood group",
    "Emergency contact", "Emergency contact name", "Alternate number", "Ph no", "Mob no.", "Mail address", "Social media", "Your socials", "How did you hear about us, and what's your WhatsApp?", "Your WhatsApp for updates?",
    "Your UPI", "Credit card", "Christian?", "Christianity", "Islam", "Buddhist?", "Are you Jain?", "Are you a Jain?", "Which community are you from?", "Which party do you support?", "Mental health", "Do you have a passport number?",
    "D.O.B.", "Birthday", "18+?", "Are you 21 +?", "Under 16?", "Are you a minor?", "M/F", "Boy or girl",
    "Gender", "Male or female?", "Pronouns", "Age", "Your age?", "Age group", "How old are you?", "Date of birth", "DOB", "Are you over 18?", "18 or over?", "Ágë",
  ]) assert.equal(cantAsk(s), true, s);
  assert.equal(cantAsk("Which are you?", ["Male", "Female"]), true);
  assert.equal(cantAsk("How can we reach you?", ["Phone number", "Post"]), true);
});

test("ordinary questions pass, with a refused word inside another or in another sense", () => {
  for (const s of [
    "Which company are you from?", "Pancake or dosa?", "Which card game do you play?", "Send a postcard?", "Do you play cards?", "Pan-India tour next?", "PAN India dates?", "Paneer or chicken?", "Will you bring your own pan?",
    "T-shirt size", "Everyone's sizes", "Your college", "Your roll number", "How did you hear about us?", "Did you find us on Instagram?", "Which mobile games do you play?", "Your number of guests?", "Laptop or headphones?", "iPhone or Android?",
    "Any allergies?", "Jain food?", "Diabetic meal?", "Do you need step-free entry?", "Disabled access needed?", "Which stage name should we use?", "Teenage Dream or Vintage?", "Language you prefer", "New age music?", "Age of Empires or Dota?", "Can you run over 21 km?",
    "Can you handle spicy food?", "Your message to the band", "Essex or Sussex?", "In-game username", "Can we send updates on WhatsApp?", "Email or WhatsApp updates?", "Did Instagram bring you here?", "Where did you see our Instagram ad?", "Phone or laptop?", "Which phone do you use?",
    "How many kids under 18 are coming?", "Female vocalist or male vocalist?", "Do you have a valid passport for the trip?", "Any medical needs?", "Your major or minor?", "A minor or E minor?", "Political comedy or satire?", "Package or single?", "Pay by UPI or cash at the food court?", "How will you travel?",
  ]) assert.equal(cantAsk(s), false, s);
  assert.equal(cantAsk("How did you hear about us?", ["Instagram", "WhatsApp", "Email", "The Hindu", "A friend"]), false);
  assert.equal(cantAsk("What will you eat?", ["Veg", "Non-veg", "Jain"]), false);
  assert.equal(cantAsk("How did you hear about us?", ["Social media"]), false);
  assert.equal(cantAsk("What will you play on?", ["Phone", "Laptop"]), false);
});
