/** Whether the open tab's disc can stay beside a note: its words have to fit on one line between the disc and the orb.
 * `words` and `acts` are how wide they are drawn, `acts` 0 with nothing to tap. */
export const discStays = (room: number, words: number, acts: number) => words <= room - 20 - (acts ? acts + 8 + 4 : 20);
