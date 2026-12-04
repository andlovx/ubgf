/**
 * Something in the players or the tournaments that stops the results from
 * being computed, such as a match between a player and nobody known. The
 * message is in Swedish: it is shown to the administrator who has to correct it.
 */
export class ResultsError extends Error {}
