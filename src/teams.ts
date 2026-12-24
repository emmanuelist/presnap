/** How a team is named in running text: "G2 Esports" -> "G2", "2GAME eSports" -> "2GAME"; "100 Thieves" stays whole. */
export function shortTeam(name: string): string {
  return name.replace(/\s+e?sports$/i, "") || name;
}

/** "G2's", "Sentinels'" */
export function possessive(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}
