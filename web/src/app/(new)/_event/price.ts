/** A price in two parts: "₹200" and, on a team's, "a person". In a file of its own, as the page's script needs it and none
 * of the rules. */
export const priceParts = (price: string) => price.split(/ (?=a person$)/) as [string, string?];
