/**
 * The rating formula: the one FIBS uses, where a match of `length` points moves
 * up to `4 * sqrt(length)` rating points from the loser to the winner, more the
 * less likely the result was.
 *
 * The arithmetic follows the club's earlier results program step by step,
 * including where it rounds (to the nearest even digit, as Java's `Math.rint`
 * does) and where it truncates, so the ratings come out the same to the last
 * decimal. Change nothing here without the tests in `ratings.test.ts`.
 */
export class RatingFormula {
  /** How many rating points the winner gains and the loser loses. */
  static adjustment(winnerRating: number, loserRating: number, length: number): number {
    const root = Math.sqrt(length);
    const difference = Math.abs(winnerRating - loserRating);
    const underdog = 1.0 / (1 + Math.pow(10, difference * (root / 2000.0)));
    const favourite = 1 - underdog;
    return winnerRating > loserRating
      ? RatingFormula.round(4 * underdog * root, 100)
      : RatingFormula.round(4 * favourite * root, 100);
  }

  /**
   * How many percent of their matches of this length the winner must win
   * against the loser to keep the difference between their ratings, with one
   * decimal. Takes the ratings after the match.
   */
  static winningPercent(winnerRating: number, loserRating: number, length: number): number {
    const difference = Math.abs(Math.trunc(winnerRating - loserRating));
    const scale = Math.sqrt(length) / 2000.0;
    const percent = RatingFormula.round(
      100 - 100 * (1 / (1 + Math.pow(10, difference * scale))),
      10,
    );
    return winnerRating > loserRating ? percent : 100 - percent;
  }

  /** `value` rounded to a step of `1 / factor`, a tie going to the even digit. */
  private static round(value: number, factor: number): number {
    return RatingFormula.rint(factor * value) / factor;
  }

  /** The nearest whole number, a tie (.5) going to the even one. */
  static rint(value: number): number {
    const floor = Math.floor(value);
    const fraction = value - floor;
    if (fraction < 0.5) return floor;
    if (fraction > 0.5) return floor + 1;
    return floor % 2 === 0 ? floor : floor + 1;
  }
}
